# Smart Restaurant Management System

**SODV2201 · Final Project: Assignment 1, Assignment 2 and fullstack integration · Tai Tran**

A full-stack web app for a fictional Calgary restaurant, **Basil & Brick**.
Customers browse the menu, order for delivery or pickup, change or cancel an
order before the kitchen starts, follow it live, book tables or special events,
and chat with an AI assistant. Staff use an admin dashboard to manage users and
the menu, move orders through the kitchen, approve bookings, close days and read
sales and feedback analytics, including an AI sentiment analysis of reviews.

| Part | Built with |
|---|---|
| Front end (Assignment 1) | Vite 8, React 19, React Router 8, Context API |
| Back end (Assignment 2) | Node.js 22+, Express 5 REST API, MySQL 8 (mysql2), express-session with a MySQL session store, bcrypt, helmet, rate limiting |
| Final project | The two integrated: React consumes the REST API, live updates over Server-Sent Events, sessions with role-based access |
| AI | Google Gemini (`gemini-3.5-flash-lite`) called from the server for the menu assistant and the review sentiment analysis, each with a local fallback |
| Tests | Vitest and Supertest (123 tests), Oxlint |

## Design

A warm navy and gold theme, built so the food is the brightest thing on the page.

- **Colours:** deep navy backgrounds, gold for actions, prices and photo frames, warm ivory text. The admin dashboard uses the same palette on a light ivory background, which is easier to read in tables.
- **Type:** Bodoni Moda for headings and prices, Jost for everything else. Both are installed from npm, so they work offline.
- **Dish photos:** every dish has a real photo from Unsplash, loaded in several sizes. If a photo cannot load, a gold plate placeholder is shown instead.
- **3D effects:** on desktop a gold cursor trails the pointer and tips in the direction it moves, and dish cards tilt toward the cursor. The effects switch off on touch screens and when the device asks for reduced motion.

---

## How to run

### 1. Install the tools (once)

- **Node.js 22.22 or newer** (Node 24 LTS recommended). Check with `node -v`.
- **MySQL 8.0 or newer**, running on your computer. MariaDB is not supported.
  - Windows or macOS: install MySQL Community Server from
    <https://dev.mysql.com/downloads/mysql/> and remember the `root` password
    you choose during set-up. Make sure the MySQL service is running.
  - With Docker instead:
    `docker run --name basil-mysql -e MYSQL_ROOT_PASSWORD=secret -p 3306:3306 -d mysql:8.4`

### 2. Install the packages

```bash
npm install
```

This installs the React app and, through a `postinstall` step, the server in
`server/`.

### 3. Tell the server how to reach MySQL

Copy `server/.env.example` to `server/.env`:

```bash
copy server\.env.example server\.env     # Windows (Command Prompt or PowerShell)
cp server/.env.example server/.env       # macOS / Linux
```

Then open `server/.env` and fill in at least:

| Setting | What to put |
|---|---|
| `DB_PASSWORD` | Your MySQL `root` password (or use `DB_USER` / `DB_PASSWORD` of another MySQL user that can create databases) |
| `SESSION_SECRET` | Any long random text. It signs the session cookie. |
| `GEMINI_API_KEY` | Optional. A free key from <https://aistudio.google.com/apikey> turns on the real AI assistant. Without it the assistant answers locally. |

`server/.env` holds your passwords, so it is ignored by Git.

### 4. Create the database

```bash
npm run db:setup
```

This creates the `smart_restaurant` database, its 14 tables and the demo data
(22 dishes, 5 accounts, 139 past orders with reviews, 12 tables, bookings and
events). Run it again at any time to start from fresh demo data.

### 5. Start the app

Use two terminals:

```bash
npm run server   # terminal 1: the API on http://localhost:4000/api
npm run dev      # terminal 2: the website on http://localhost:5173
```

Open <http://localhost:5173>. The Vite dev server forwards every `/api`
request to Express, so the browser only talks to one address.

To run it the way it would be deployed, build the React app and let Express
serve it: `npm run build`, then `npm start`, and open <http://localhost:4000>.

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the React dev server with hot reload |
| `npm run server` | Start the Express API (restarts when server files change) |
| `npm run db:setup` | Create or reset the MySQL database with demo data |
| `npm test` | Run the 34 front-end and shared-rule tests |
| `npm run test:server` | Run the 89 API tests against a separate test database |
| `npm run lint` | Check the code with Oxlint |
| `npm run build` | Production build of the React app into `dist/` |
| `npm start` | Start Express in production style, serving the API and `dist/` |

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Customer | `customer@demo.com` | `demo123` |
| Admin | `admin@demo.com` | `admin123` |

The sign-in page has buttons that fill these in. Three more customers
(`priya.shah@example.com`, `marcus.lee@example.com`, `sofia.rossi@example.com`)
also use `demo123`. Guests can order and book without an account; if they sign
up or sign in later, their orders and bookings move into the account.

**Tip for testing:** sign-ins are stored in a session cookie, so every tab of
the same browser shares one sign-in. To be a customer and the admin at the same
time, open the admin in a private (incognito) window or another browser. Changes
made on one side appear on the other within a second, without refreshing.

### If something does not start

| Message | Fix |
|---|---|
| `Could not connect to MySQL ... ECONNREFUSED` | MySQL is not running, or `DB_HOST` / `DB_PORT` are wrong. |
| `Access denied for user 'root'@'localhost'` | `DB_USER` or `DB_PASSWORD` in `server/.env` is wrong. |
| `Unknown database 'smart_restaurant'` or missing tables | Run `npm run db:setup`. |
| The site shows "Cannot reach the restaurant server" | Start the API with `npm run server`, then click "Try again". |
| Port 4000 is busy | Set another `PORT` in `server/.env`; the dev server follows it. |

---

## Features

### Customer
- **Menu** by category (starters, mains, desserts, beverages) with descriptions,
  ingredients, prices and dietary badges; search (also searches ingredients),
  dietary filters, maximum price and sorting, kept in the URL.
- **Cart and checkout** for **delivery or pickup** (GST 5%, $4.99 delivery,
  free over $50, $15 delivery minimum). The server re-prices every dish and
  refuses sold-out ones.
- **Change an order** while it is still new: add dishes, change quantities,
  remove dishes or cancel. Once the kitchen starts, the order is locked.
- **Live order page** (Order received → Preparing → Ready or On the way →
  Delivered or Picked up) that updates on its own, then asks for a rating.
- **Reservations**: tables for 1 to 12 guests, confirmed right away and given
  the smallest free table; **special events** (birthday parties, corporate
  gatherings, anniversaries) for 10 to 60 guests in the private dining room,
  approved by the restaurant. Full, past and closed times are shown as
  unavailable. Bookings can be **changed or cancelled**.
- **Notifications**: a bell in the header lists confirmations and every change
  made by the restaurant, and a pop-up appears when one arrives.
- **Optional account**: profile and dietary preferences, password change, order
  history with "Order again", bookings, and deleting the account.

### AI assistant
A chat window on every customer page. The server sends the question to Google
Gemini together with live facts from the database; without a key, or if Gemini
does not answer in 8 seconds, it answers from the same facts locally. See
[The AI assistant](#the-ai-assistant).

### Admin (`/admin`)
- **Dashboard**: orders and sales today, orders in the kitchen, event requests
  waiting, tables booked today, average rating, orders per day or week, most
  ordered dishes, and an AI sentiment analysis of the reviews: positive,
  neutral and negative shares, what customers like, what to improve and a
  short summary.
- **Orders**: a kitchen board (New → Preparing → Ready) with one button per
  next step, cancel with confirmation, and a searchable history. New orders
  appear without refreshing.
- **Reservations**: filter by status, type and date; approve or decline event
  requests, cancel bookings, and **close a day** (holidays, private hire) so no
  one can book it.
- **Menu**: create, edit and delete dishes, mark dishes sold out and choose
  today's special. Customers see the change immediately.
- **Users**: search accounts, create customers or admins, change details or
  roles, and delete accounts.
- **Reset demo data** restores the starting data (can be turned off with
  `ALLOW_DEMO_RESET=false`).

---

## Assignment 2: the back end

```
Browser                         Express API (server/)                          MySQL
React page                      /api/... route                                 smart_restaurant
  → context action                → session + signed-in user (middleware)
    → service: fetch('/api/…')    → requireAuth / requireAdmin / ownership
                                  → service: validate, run SQL in a transaction → 14 tables
  ← JSON (or { error })         ← response with a status code
EventSource('/api/stream')    ← publish('orders', …) after every change: each open page reloads only what changed
```

### Where each requirement is covered

| Requirement | How it works | Where (in `server/src/` unless noted) |
|---|---|---|
| RESTful API with Node.js and Express | Express 5. One router per resource, JSON in and out, status codes 200, 201, 204, 400, 401, 403, 404, 409, 413, 429, 503. Errors are always `{ "error": { "message", "fields" } }`. | `app.js`, `routes/`, `middleware/errors.js` |
| User management | Sign up, view, update and delete your own account; admins list, search, create, update (including role) and delete accounts. Customers and administrators are told apart by `users.role`. | `routes/users.js`, `routes/auth.js`, `services/userService.js`; `src/pages/Account.jsx`, `src/pages/admin/AdminUsers.jsx` |
| Menu management | Anyone can view and filter; admins add, update, delete, mark sold out and pick the special. Each dish has name, category, description, ingredients, price and dietary tags. | `routes/menu.js`, `services/menuService.js` |
| Order management | Create orders; add or remove dishes and change quantities while the order is new; view details, status and status history; cancel; admins move it through the kitchen. | `routes/orders.js`, `services/orderService.js`; `src/pages/OrderStatus.jsx` |
| Reservation management | Make, view, change and cancel bookings with date, time, number of guests and type (table or event). | `routes/reservations.js`, `services/reservationService.js` |
| Event management | Birthday, corporate, anniversary or other events with date, start time, 10 to 60 guests and additional requirements; admins approve or decline; changes go back for approval. | `routes/events.js`, `services/eventService.js` |
| Authentication and authorization | Passwords hashed with bcrypt. `requireAuth` and `requireAdmin` guard routes; every order, booking and notification query is filtered by owner, so customers see only their own data and guests only what they created in this browser. | `middleware/auth.js` |
| Data validation | Required fields, email and phone formats, prices above $0 and up to $500, quantities 1 to 20, dishes that exist and are not sold out, the delivery minimum, valid dates (today to 60 days ahead) and times (11:00 AM to 9:00 PM, not in the past). The forms use the same rules from `shared/validation.js` for instant feedback, and the server checks again. | `shared/validation.js`, `services/` |
| Reservation validation | No double booking: every table booking fills half-hour rows in `reservation_slots`, whose primary key (table, date, time) makes the same table impossible to book twice, even when two people click at the same moment. Events fill `event_slots` (one event in the room at a time). Closed days, opening hours, past times and events with less than 2 days' notice are refused. | `db/schema.sql`, `services/reservationService.js`, `services/eventService.js`, `services/closureService.js` |
| Database | MySQL 8 with foreign keys, unique keys and CHECK constraints; prices are `DECIMAL`, ingredients and tags are `JSON`. | `db/schema.sql`, `db/seed.js`, `db/setup.js`, `db/pool.js` |
| Session management | `express-session` stores sessions in the MySQL `sessions` table, so sign-ins survive a server restart. The `bb.sid` cookie is `httpOnly`, `sameSite=lax`, lasts 7 days and renews on every visit. The session ID changes at sign-in, and sign-out destroys it. | `app.js`, `middleware/auth.js` |
| Admin dashboard API | `GET /api/admin/dashboard` computes the numbers, charts and feedback summary in the server; the admin routes above manage users, menu items, orders, reservations, events and closed days. | `routes/admin.js`, `services/dashboardService.js`, `services/analytics.js` |
| AI integration: AI Menu Assistant | `POST /api/assistant` asks Gemini with live facts from MySQL, or answers locally. | `services/assistant/` |

Extras: live updates with Server-Sent Events (`routes/stream.js`,
`services/live.js`), security headers with helmet, rate limits on sign-in,
sign-up and the assistant, and graceful shutdown.

### REST API

All routes start with `/api`. "Owner" means the signed-in customer who made the
record, or the guest whose browser made it; admins can open every record.

| Method | Path | Who | What it does |
|---|---|---|---|
| GET | `/health` | Anyone | Checks the API and the database |
| GET | `/stream` | Anyone | Server-Sent Events that announce what changed |
| GET | `/auth/me` | Anyone | The signed-in user, or `null` |
| POST | `/auth/register` | Anyone | Create a customer account and sign in |
| POST | `/auth/login` | Anyone | Sign in |
| POST | `/auth/logout` | Anyone | Sign out |
| GET, PATCH, DELETE | `/users/me` | Signed in | View, update or delete your own account (delete asks for the password) |
| PUT | `/users/me/password` | Signed in | Change your password |
| GET, POST | `/users` | Admin | List and search users; create a user |
| GET | `/users/:id` | Admin or that user | View one user |
| PATCH, DELETE | `/users/:id` | Admin | Update (including role) or delete a user |
| GET | `/menu` | Anyone | Menu, with `category`, `diet`, `max`, `q` and `sort` filters |
| GET | `/menu/popular` | Anyone | Most ordered dishes |
| GET | `/menu/:id` | Anyone | One dish |
| POST | `/menu` | Admin | Add a dish |
| PUT, DELETE | `/menu/:id` | Admin | Update or delete a dish |
| PATCH | `/menu/:id/availability` | Admin | Mark a dish available or sold out |
| PUT | `/menu/:id/special` | Admin | Make a dish today's special |
| GET, POST | `/orders` | Owner (admins see all) | List orders; place an order |
| GET | `/orders/:code` | Owner | One order with items and status history |
| POST | `/orders/:code/items` | Owner | Add a dish while the order is new |
| PATCH, DELETE | `/orders/:code/items/:itemId` | Owner | Change the quantity or remove a dish while the order is new |
| POST | `/orders/:code/cancel` | Owner | Cancel while the order is new (admins: until it is ready) |
| PATCH | `/orders/:code/status` | Admin | Move the order to its next step |
| POST | `/orders/:code/feedback` | Owner | Rate a finished order |
| GET | `/reservations/availability` | Anyone | Free and full times for a date and party size |
| GET, POST | `/reservations` | Owner (admins see all) | List table bookings; book a table |
| GET, PATCH | `/reservations/:code` | Owner | View or change a booking |
| POST | `/reservations/:code/cancel` | Owner | Cancel a booking |
| GET | `/events/availability` | Anyone | Free times for the private room on a date |
| GET, POST | `/events` | Owner (admins see all) | List events; request an event |
| GET, PATCH | `/events/:code` | Owner | View or change an event |
| POST | `/events/:code/cancel` | Owner | Cancel an event |
| PATCH | `/events/:code/status` | Admin | Approve (`confirmed`) or decline (`cancelled`) |
| GET | `/closures` | Anyone | Upcoming closed days |
| POST | `/closures` | Admin | Close a day |
| DELETE | `/closures/:date` | Admin | Reopen a day |
| GET, POST | `/notifications`, `/notifications/read-all` | Owner | Your notifications; mark them all read |
| GET, POST | `/assistant` | Anyone | Assistant info and sample questions; ask a question |
| GET | `/admin/dashboard?period=week\|month` | Admin | Everything the dashboard shows |
| GET | `/admin/feedback/sentiment?period=week\|month` | Admin | AI sentiment analysis of the reviews |
| POST | `/admin/reset-demo` | Admin | Restore the demo data |

Example with curl (macOS or Linux terminal, or Git Bash on Windows):

```bash
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"customer@demo.com","password":"demo123"}' http://localhost:4000/api/auth/login
curl -b cookies.txt http://localhost:4000/api/orders
```

### Database

| Table | Holds |
|---|---|
| `users` | Customers and admins: name, email (unique), bcrypt password hash, phone, address, role, dietary preferences |
| `menu_items` | Dishes: name (unique), category, description, ingredients, price, dietary tags, spicy, available, today's special |
| `orders`, `order_items` | Orders (customer details, delivery or pickup, totals, status) and their dishes, priced when ordered |
| `order_status_history` | When each order reached each step |
| `feedback` | One rating and comment per finished order |
| `restaurant_tables` | The 12 tables: four for 2, four for 4, two for 6, one for 8 and one for 12 |
| `reservations`, `reservation_slots` | Table bookings and the half-hour slots each one holds (90 minutes per booking) |
| `events`, `event_slots` | Event requests and the half-hour slots they hold in the private room (3 hours per event) |
| `closures` | Days the restaurant is closed |
| `notifications` | Messages shown under the bell |
| `sessions` | Login sessions (managed by express-mysql-session) |

Orders, bookings and events are stored with a number and shown with a prefix
(`ORD-1001`, `RES-2001`, `EVT-3001`). Guests' records carry a random token kept
in their session instead of a user ID.

### Authentication, sessions and security

- Passwords are hashed with **bcrypt** and never sent back by the API.
- Signing in **regenerates the session** (no session fixation); signing out
  destroys it. The browser only holds a signed, `httpOnly` cookie.
- **Roles** are checked on the server for every admin route, and ownership is
  part of every query, so changing a URL cannot open someone else's order.
- Admins cannot delete their own account from the admin page, and the last
  admin cannot be deleted or made a customer, so the restaurant always keeps
  an admin.
- **Prices and totals** are always calculated on the server from the database.
- All SQL uses **placeholders** (`?`), so input cannot change a query.
- **Rate limits**: 10 failed sign-ins per 15 minutes, 10 new accounts per hour
  and 20 assistant questions per minute from one address.
- **helmet** adds security headers, and JSON bodies are limited to 100 KB.

### The AI assistant

`POST /api/assistant` builds a context from MySQL every time: the live menu
with prices, dietary tags and sold-out dishes, today's special, the most ordered
dishes, upcoming closed days, and the customer's own orders and dietary
preferences.

- **With `GEMINI_API_KEY`** (Option 1 of the brief): the server sends the
  question and those facts to Gemini (`gemini-3.5-flash-lite`, a model on
  Google's free tier). The instructions tell it to use only those facts, keep
  answers short and stay on restaurant topics. The key stays on the server.
- **Without a key, or if Gemini fails or takes longer than 8 seconds**
  (Option 2): the server answers with the keyword engine from Assignment 1,
  using the same live facts. The chat window says whether Gemini is on.

The six sample questions from the brief are kept in
`server/src/services/assistant/dataset.js` and are also given to Gemini as
examples of tone. With the demo data the local engine answers them word for
word:

| Customer question | Response |
|---|---|
| What are today's specials? | Today's special is Chicken Alfredo for $18.99. |
| What vegetarian meals do you have? | We offer Vegetable Pasta, Margherita Pizza, and Garden Salad. |
| What do you recommend? | Based on popular orders, we recommend our Chicken Alfredo. |
| Do you have gluten-free options? | Yes. We offer gluten-free pasta and selected salads. |
| What is the most popular dessert? | Our Chocolate Lava Cake is our most popular dessert. |
| What did I order last time? | Your previous order was Chicken Alfredo and Chocolate Lava Cake. |

(The last answer needs the demo customer, who has that order.)

---

## Final project: fullstack integration

The React front end from Assignment 1 and the Express and MySQL back end from
Assignment 2 run as one system. Every page reads and writes through the REST
API; the only thing kept in the browser is the cart.

| Integration requirement | How it works | Where |
|---|---|---|
| Customer orders submitted through React are stored in and read back from the database | Checkout sends `POST /api/orders`; the order page and the account history read `GET /api/orders` and `GET /api/orders/:code`. A new order can be changed with the item routes. | `src/pages/Checkout.jsx`, `src/pages/OrderStatus.jsx`, `src/services/orderService.js`, `server/src/services/orderService.js` |
| Reservations and event bookings are created, updated and displayed dynamically | The form asks the server which times are free, then creates, changes or cancels the booking; every open list refreshes when anyone changes a booking. | `src/pages/Reservations.jsx`, `src/services/reservationService.js`, `server/src/services/reservationService.js` |
| The admin dashboard updates menu items and monitors orders and reservations in real time | After every change the server publishes a short "orders changed" message over Server-Sent Events (`/api/stream`), and each open page reloads only that list. | `server/src/services/live.js`, `src/services/live.js`, `src/context/RestaurantProvider.jsx` |
| AI integration | The menu assistant and the review sentiment analysis, both with Gemini and a local fallback. | `server/src/services/assistant/`, `server/src/services/sentiment.js` |
| Proper API calls, state updates and error handling | One fetch wrapper turns server errors into messages the forms show; the restaurant context saves each person's lists in one update and shows a "Try again" banner when the server cannot be reached. | `src/services/api.js`, `src/context/RestaurantProvider.jsx`, `src/components/layout/CustomerLayout.jsx` |
| Security: sessions and role-based access | Session cookie with a MySQL session store; `requireAuth`, `requireAdmin` and owner filters on the server; protected routes in React. | `server/src/middleware/auth.js`, `src/components/common/ProtectedRoute.jsx` |

### Optional enhancement: AI sentiment analysis of reviews

`GET /api/admin/feedback/sentiment` (admins only) labels every review in the
chosen period as positive, neutral or negative, lists what customers like and
what to improve, and writes a two-sentence summary for the manager. With a
Gemini key the reviews go to Gemini, which must answer in JSON; the server
checks that answer and keeps it until a new review arrives. Without a key, or if
Gemini fails, a built-in analysis uses the star rating and opinion words, with
simple negation such as "not fresh". The dashboard shows which one produced the
result.

### Development workflow

Assignments 1 and 2 were built commit by commit on `main`. The final phase used
one branch per change, each merged into `main` with a merge commit, so the
GitHub history shows the branches:

| Branch | What it changed |
|---|---|
| `fix/chat-panel-height` | Kept the chat panel below the header on short screens, and kept the chat button's name for screen readers on phones |
| `feature/feedback-sentiment` | A shared Gemini client, the sentiment analysis API and its dashboard panel |
| `fix/first-load-alerts` | Stopped old orders from popping up as new when an admin signs in |
| `docs/final-project` | This documentation |

### Challenges and how they were solved

- **Two people booking the last table at the same moment.** Checking that a
  table is free and then inserting can let both requests through. Each booking
  now inserts one row per half hour into `reservation_slots`, whose primary key
  (table, date, time) makes MySQL reject the second one. A test sends three
  requests at once and only one gets the table.
- **Connecting to MySQL 8.** Its default login method needs the server's public
  key over a plain local connection, so the pool allows key retrieval only for
  `localhost`.
- **Lists from the wrong person after signing in or out.** A reply that arrives
  after the person changed is dropped, and all of a person's lists are saved in
  one update. That also fixed old orders popping up as "new" for the admin.
- **Dates and times.** MySQL stores UTC, and the server runs on the restaurant's
  time zone (America/Edmonton), so "today" and booking times match Calgary.
- **Two dev servers.** Vite forwards `/api` to Express on the `PORT` set in
  `server/.env`, and the app must be opened at the address Vite prints, because
  another project may already hold port 5173.
- **One browser, two roles.** Every tab shares the session cookie, so the admin
  is tested in a private window while the customer uses a normal one.

## Assignment 1 requirements

| Requirement | Where |
|---|---|
| Browse the menu by category with descriptions, ingredients and prices | `src/pages/Menu.jsx`, `src/components/menu/DishCard.jsx`, `src/pages/MenuItemDetail.jsx` |
| Filter or search by category, dietary restrictions or price | `src/components/menu/MenuFilters.jsx`, `shared/menuFilters.js` |
| Order for delivery or pickup, manage the cart | `src/pages/Cart.jsx`, `src/context/CartProvider.jsx`, `src/components/orders/OrderTypePicker.jsx` |
| Order confirmation and order status updates | `src/pages/Checkout.jsx`, `src/pages/OrderStatus.jsx`, `src/components/orders/OrderTracker.jsx` |
| Book tables for a date and time; reserve special events | `src/pages/Reservations.jsx`, `src/components/reservations/` |
| Confirmation notifications after a reservation | `src/components/layout/NotificationBell.jsx`, `server/src/services/notificationService.js` |
| Optional accounts: preferences, order history, manage reservations | `src/pages/Login.jsx`, `src/pages/Register.jsx`, `src/pages/Account.jsx` |
| AI assistant | `src/components/chat/ChatWidget.jsx`, `server/src/services/assistant/` |
| Admin CRUD for menu items and real-time availability | `src/pages/admin/AdminMenu.jsx`, `src/components/admin/MenuItemForm.jsx` |
| Admin monitors orders and updates status | `src/pages/admin/AdminOrders.jsx`, `src/components/admin/OrderTicket.jsx` |
| Admin manages reservations and events | `src/pages/admin/AdminReservations.jsx` |
| Optional analytics: orders per day or week, popular items, feedback summary | `src/pages/admin/AdminDashboard.jsx`, `src/components/admin/Charts.jsx`, `server/src/services/analytics.js` |

### React concepts used

| Concept | Examples |
|---|---|
| Components and props | `DishCard`, `GuestCheck`, `OrderTicket`, `ChangeBookingDialog` |
| Callbacks from child to parent | `onAdd`, `onChange`, `onSave`, `onCancel`, `onAdvance` |
| `useState` | forms, filters, chat messages, dialogs |
| `useEffect` | loading data from the API, the live-update subscription, saving the cart, auto-scroll in chat |
| `useRef` | uncontrolled sign-in form, `<dialog>`, chat scroll, the 3D cursor, the latest signed-in person |
| `useMemo` / `useCallback` | context values and actions in the providers |
| Context API | `AuthProvider`, `RestaurantProvider`, `CartProvider`, `ToastProvider` with the hooks `useAuth`, `useRestaurant`, `useCart`, `useToast` |
| Custom hooks | `hooks/useNow.js`, `hooks/useTilt.js`, `useAvailability` in `Reservations.jsx` |
| React Router | layout routes with `<Outlet />`, `NavLink`, `useParams`, `useSearchParams`, `useNavigate`, protected routes, 404 route |
| Controlled vs uncontrolled inputs | controlled: checkout, booking, admin forms · uncontrolled: `Login.jsx` |
| Error boundary (class component) | `components/common/ErrorBoundary.jsx` |

---

## How the front end uses the API

```
main.jsx
└── BrowserRouter
    └── ToastProvider            pop-up messages                          useToast()
        └── AuthProvider         GET /api/auth/me, sign in and out         useAuth()
            └── RestaurantProvider  menu, orders, bookings, notifications  useRestaurant()
                └── CartProvider    cart + delivery/pickup (this browser)  useCart()
                    └── App         routes
                        ├── CustomerLayout  header, footer, chat, <Outlet />
                        └── AdminLayout     sidebar, <Outlet />   (admins only)
```

- `src/services/api.js` wraps `fetch`: it sends JSON, includes the session
  cookie, and turns error responses into an `ApiError` with the message and
  field errors, which forms show next to each field.
- `RestaurantProvider` loads everything once, then listens to
  `/api/stream`. When the server says "orders changed", it reloads only the
  orders, so the kitchen board and the customer's order page stay in sync.
- Pages wait for the first answer instead of flashing empty lists, and a banner
  with "Try again" appears if the server cannot be reached.
- Business rules used on both sides (prices, validation, time slots, order
  steps) live once in `shared/` and are imported by React (as `@shared/...`)
  and by Express.
- Only the cart stays in the browser (localStorage), and it stores dish IDs and
  quantities only; names, prices and availability always come from the server.

## Folder structure

```
├── src/                    React app (Assignment 1, now talking to the API)
│   ├── components/         admin, chat, common, layout, menu, orders, reservations
│   ├── context/            Auth, Restaurant, Cart and Toast providers + hooks
│   ├── hooks/              useNow, useTilt
│   ├── pages/              customer pages; admin/ for the dashboard pages
│   ├── services/           api.js (fetch wrapper) and one service per resource
│   ├── styles/             navy and gold theme, one file per area
│   └── utils/              chart ticks, focus helper
├── shared/                 Rules used by React and Express: restaurant info, prices,
│                           validation, time slots, menu filters, order steps (+ tests)
└── server/                 Express API (Assignment 2)
    ├── .env.example        Settings to copy into server/.env
    ├── src/
    │   ├── app.js          Express app: security, sessions, routers, errors
    │   ├── server.js       Starts the API after checking MySQL
    │   ├── config.js       Reads server/.env
    │   ├── db/             schema.sql, setup and seed scripts, connection pool, menu data
    │   ├── middleware/     auth (sessions, roles, ownership), errors, rate limits
    │   ├── routes/         auth, users, menu, orders, reservations, events,
    │   │                   notifications, assistant, admin, stream, health
    │   ├── services/       the business logic and SQL for each resource, plus gemini.js
    │   │   │               (shared AI client) and sentiment.js (review analysis)
    │   │   └── assistant/  menu assistant: Gemini instructions, local engine, sample dataset
    │   └── utils/          HTTP errors, ID parsing
    └── test/               API tests (Vitest + Supertest)
```

## Error handling

- **Forms** show a message under each invalid field, a summary at the top, and
  move focus to the first problem. The same messages come back from the server
  in `error.fields` if a rule is broken there.
- **The API** answers with a clear status code and message: 400 for invalid
  input, 401 when sign-in is needed, 403 for staff-only actions, 404 for
  unknown records, 409 for conflicts (a taken table, a used email, an order the
  kitchen already started), 429 for too many attempts and 503 when MySQL is
  down. Unexpected errors are logged and return a generic 500 message.
- **Database rules back up the code**: unique keys, foreign keys and CHECK
  constraints refuse bad data even if a bug slipped through.
- **Rendering errors** are caught by `ErrorBoundary`; unknown pages, dishes and
  orders show a helpful empty state; broken photos fall back to a placeholder.

## Testing

```bash
npm test             # 34 tests: prices, validation, menu filters, chart ticks
npm run test:server  # 89 tests: the whole API against MySQL
npm run lint         # 0 warnings
npm run build        # production build
```

The server tests run the real Express app against a separate database,
`smart_restaurant_test`, which is rebuilt before the run and reset before each
test file (it uses the MySQL login from `server/.env`). They cover sign-up,
sessions and permissions, admin user rules, menu validation, orders
(server-side prices, sold-out dishes, editing, kitchen steps, notifications,
feedback, guest orders moving into a new account), table bookings (smallest
table, closed days, changes, three simultaneous requests for the last table),
events, the dashboard numbers, the assistant and the review sentiment analysis,
including the Gemini requests and their fallbacks.

## Development phases

The Git history follows the build. Assignment 1: project set-up, data layer and
services, context providers, layout and routing, menu, cart and checkout,
reservations, accounts, AI assistant, admin pages, dashboard, tests, then the
navy and gold redesign with dish photos and 3D effects. Assignment 2: shared
rules moved to `shared/`, the Express server, MySQL schema and demo data,
accounts and sessions, the menu, orders, table bookings, events, dashboard and
assistant APIs, the API tests, connecting the React app to the API, and admin
user management. Final project: polish and bug fixes, the AI review sentiment
analysis and this documentation, each on its own branch merged into `main`.

---

*Basil & Brick is fictional. Fonts: Bodoni Moda and Jost (SIL Open Font
License), installed from npm. Dish photos: Unsplash, credited below.*

## Photo credits

Dish photos come from [Unsplash](https://unsplash.com) and are used under the
[Unsplash License](https://unsplash.com/license).

| Dish | Photographer |
|---|---|
| Garden Salad | [logan jeffrey](https://unsplash.com/photos/vegetable-salad-on-white-ceramic-plate-yiGU1vhY3l4) |
| Caesar Salad | [Cliffer Rebelo](https://unsplash.com/photos/a-delicious-caesar-salad-ready-to-be-eaten-_SUBifWXat0) |
| Garlic Bread | [Louis Hansel](https://unsplash.com/photos/garlic-bread-yl33be56sbg) |
| Tomato Bruschetta | [Diego Arenas de Rodrigo](https://unsplash.com/photos/bruschetta-with-fresh-tomatoes-and-herbs-JK1Iog4H4u0) |
| Crispy Calamari | [Julia Fiander](https://unsplash.com/photos/pile-of-fried-calamari-served-on-a-dark-plate-K7S_ZeCl9SI) |
| Tomato Basil Soup | [sunorwind](https://unsplash.com/photos/tomato-soup-in-white-ceramic-bowl-xBaa9lSMvP0) |
| Chicken Alfredo | [Sanket Deorukhkar](https://unsplash.com/photos/chicken-with-a-creamy-sauce-and-roasted-bread-q6AUy_Q7JDw) |
| Vegetable Pasta | [R Eris](https://unsplash.com/photos/a-white-plate-topped-with-pasta-and-vegetables-fzWWN44yN_w) |
| Margherita Pizza | [Brelyn Bashrum](https://unsplash.com/photos/a-margherita-pizza-with-fresh-basil-and-tomatoes-OHKYsQUnLwQ) |
| Spicy Diavola Pizza | [Husien Bisky](https://unsplash.com/photos/a-whole-pepperoni-pizza-on-a-dark-background-fHX9cScxh4o) |
| Gluten-Free Penne Bolognese | [Ben Lei](https://unsplash.com/photos/penne-pasta-with-meat-sauce-flFd8L7_B3g) |
| Grilled Salmon | [Bundo Kim](https://unsplash.com/photos/salmon-fillet-with-asparagus-and-dill-sauce-WWFPlYf1gLY) |
| Ribeye Steak | [Paras Kapoor](https://unsplash.com/photos/a-piece-of-meat-on-a-plate-6tY9wWLbL8k) |
| Chocolate Lava Cake | [joe boshra](https://unsplash.com/photos/molten-chocolate-lava-cake-with-ice-cream-and-powdered-sugar-poR8qapX99o) |
| Classic Tiramisu | [phoebe lynch](https://unsplash.com/photos/a-delicious-tiramisu-dessert-with-cocoa-powder-kBRJ6dhhmYQ) |
| Strawberry Cheesecake | [A Studios](https://unsplash.com/photos/a-cheesecake-with-strawberries-on-top-of-it-rtYkyWeX-KI) |
| Mango Sorbet | [Maria Petersson](https://unsplash.com/photos/yellow-cream-on-white-ceramic-bowl-Rw5vxZiM9rk) |
| Fresh Lemonade | [Mohammad Abbasi](https://unsplash.com/photos/a-glass-of-lemonade-on-a-wooden-table-Ic08Jw3XysQ) |
| Peach Iced Tea | [Ashley Winkler](https://unsplash.com/photos/clear-drinking-glass-with-orange-liquid-3yioyf0-SMY) |
| Cappuccino | [Ebru Doğan](https://unsplash.com/photos/a-cappuccino-on-a-saucer-on-a-table-P6P56sEEqn8) |
| Blood Orange Soda | [Poul Hoang](https://unsplash.com/photos/a-blood-orange-drink-with-a-black-straw-in-a-glass-9tV4oU3Syug) |
| Sparkling Water | [Thao LEE (hthaostudio.com)](https://unsplash.com/photos/splash-of-water-in-drinking-glass-with-sliced-lemon-WRfgYQWezh8) |
