import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RestaurantContext } from './RestaurantContext.js'
import { useAuth } from './AuthContext.js'
import * as adminService from '../services/adminService.js'
import { getErrorMessage } from '../services/apiError.js'
import { subscribeToChanges } from '../services/live.js'
import * as menuService from '../services/menuService.js'
import * as notificationService from '../services/notificationService.js'
import * as orderService from '../services/orderService.js'
import * as reservationService from '../services/reservationService.js'

const EVERYTHING = ['menu', 'popular', 'orders', 'reservations', 'notifications']
const PRIVATE_LISTS = ['orders', 'reservations', 'notifications']
const NOTHING_PRIVATE = { owner: null, orders: [], reservations: [], notifications: [] }

const LISTS_FOR_TOPIC = {
  menu: ['menu', 'popular'],
  orders: ['orders', 'popular'],
  feedback: ['orders'],
  reservations: ['reservations'],
  events: ['reservations'],
  notifications: ['notifications'],
}

const replaceById = (list, record) =>
  list.some((entry) => entry.id === record.id) ? list.map((entry) => (entry.id === record.id ? record : entry)) : [record, ...list]

export function RestaurantProvider({ children }) {
  const { user, ready } = useAuth()
  const owner = user ? `${user.role}:${user.id}` : 'guest'
  const ownerRef = useRef(owner)
  const [menu, setMenu] = useState([])
  const [popular, setPopular] = useState([])
  // Orders, bookings and notifications belong to whoever is signed in, so they are tagged with that person.
  const [privateLists, setPrivateLists] = useState(NOTHING_PRIVATE)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [liveTick, setLiveTick] = useState({})

  useLayoutEffect(() => {
    ownerRef.current = owner
  }, [owner])

  // Writes some of the current person's lists in one update. A reply that arrives after someone
  // signed in or out belongs to the previous person, so it is dropped.
  const setPrivate = useCallback(
    (changes) =>
      setPrivateLists((current) => {
        if (owner !== ownerRef.current) return current
        const base = current.owner === owner ? current : { ...NOTHING_PRIVATE, owner }
        const next = { ...base }
        for (const [name, update] of Object.entries(changes)) {
          next[name] = typeof update === 'function' ? update(base[name]) : update
        }
        return next
      }),
    [owner],
  )

  const load = useCallback(
    async (lists) => {
      const fetchers = {
        menu: menuService.fetchMenu,
        popular: menuService.fetchPopular,
        orders: orderService.fetchOrders,
        reservations: reservationService.fetchBookings,
        notifications: notificationService.fetchNotifications,
      }
      const names = [...new Set(lists)]
      const results = await Promise.allSettled(names.map((name) => fetchers[name]()))
      const loaded = Object.fromEntries(
        results.flatMap((result, index) => (result.status === 'fulfilled' ? [[names[index], result.value]] : [])),
      )
      if ('menu' in loaded) setMenu(loaded.menu)
      if ('popular' in loaded) setPopular(loaded.popular)
      // All of the person's lists land together (even if one request failed), so pages and pop-up
      // watchers never see a half-loaded set, such as bookings without the orders.
      if (names.some((name) => PRIVATE_LISTS.includes(name))) {
        setPrivate(Object.fromEntries(PRIVATE_LISTS.filter((name) => name in loaded).map((name) => [name, loaded[name]])))
      }
      const failure = results.find((result) => result.status === 'rejected')
      setLoadError(failure ? getErrorMessage(failure.reason, 'Could not load the latest data from the server.') : '')
      setLoading(false)
    },
    [setPrivate],
  )

  useEffect(() => {
    if (!ready) return undefined
    let active = true
    Promise.resolve().then(() => active && load(EVERYTHING))
    return () => {
      active = false
    }
  }, [ready, load])

  useEffect(
    () =>
      subscribeToChanges((topics) => {
        load(topics.flatMap((topic) => LISTS_FOR_TOPIC[topic] ?? []))
        setLiveTick((current) => Object.fromEntries([...Object.entries(current), ...topics.map((topic) => [topic, (current[topic] ?? 0) + 1])]))
      }),
    [load],
  )

  const actions = useMemo(() => {
    const thenLoad = (lists) => (result) => {
      load(lists)
      return result
    }
    const keepOrder = (order) => {
      setPrivate({ orders: (current) => replaceById(current, order) })
      return order
    }
    const keepBooking = (booking) => {
      setPrivate({ reservations: (current) => replaceById(current, booking) })
      return booking
    }

    return {
      refresh: () => load(EVERYTHING),
      placeOrder: (input) => orderService.placeOrder(input).then(keepOrder).then(thenLoad(['notifications', 'popular'])),
      addOrderItem: (id, itemId, quantity) => orderService.addOrderItem(id, itemId, quantity).then(keepOrder),
      updateOrderItem: (id, itemId, quantity) => orderService.updateOrderItem(id, itemId, quantity).then(keepOrder),
      removeOrderItem: (id, itemId) => orderService.removeOrderItem(id, itemId).then(keepOrder),
      cancelOrder: (id) => orderService.cancelOrder(id).then(keepOrder).then(thenLoad(['notifications'])),
      updateOrderStatus: (id, status) => orderService.updateOrderStatus(id, status).then(keepOrder),
      submitFeedback: (id, feedback) => orderService.submitFeedback(id, feedback).then(keepOrder),
      createReservation: (form) => reservationService.createBooking(form).then(keepBooking).then(thenLoad(['notifications'])),
      updateReservation: (booking, changes) =>
        reservationService.updateBooking(booking, changes).then(keepBooking).then(thenLoad(['notifications'])),
      cancelReservation: (booking) => reservationService.cancelBooking(booking).then(keepBooking).then(thenLoad(['notifications'])),
      setEventStatus: (booking, status) => reservationService.setEventStatus(booking, status).then(keepBooking),
      createMenuItem: (input) => menuService.createMenuItem(input).then(thenLoad(['menu'])),
      updateMenuItem: (id, input) => menuService.updateMenuItem(id, input).then(thenLoad(['menu'])),
      deleteMenuItem: (id) => menuService.deleteMenuItem(id).then(thenLoad(['menu', 'popular'])),
      setItemAvailability: (id, available) => menuService.setItemAvailability(id, available).then(thenLoad(['menu'])),
      setTodaysSpecial: (id) => menuService.setTodaysSpecial(id).then(thenLoad(['menu'])),
      markAllNotificationsRead: () => notificationService.markAllNotificationsRead().then(thenLoad(['notifications'])),
      resetDemoData: () => adminService.resetDemoData().then(thenLoad(EVERYTHING)),
    }
  }, [load, setPrivate])

  const mine = privateLists.owner === owner ? privateLists : NOTHING_PRIVATE
  // True on the first visit and right after someone signs in or out, until their lists arrive.
  const waiting = loading || privateLists.owner !== owner

  const value = useMemo(
    () => ({
      menu,
      popular,
      orders: mine.orders,
      reservations: mine.reservations,
      notifications: mine.notifications,
      loading: waiting,
      loadError,
      liveTick,
      ...actions,
    }),
    [menu, popular, mine, waiting, loadError, liveTick, actions],
  )

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>
}
