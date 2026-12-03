CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL DEFAULT '',
  address VARCHAR(200) NOT NULL DEFAULT '',
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  password_hash CHAR(60) NOT NULL,
  dietary_preferences JSON NOT NULL DEFAULT (JSON_ARRAY()),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
) ENGINE = InnoDB;

CREATE TABLE menu_items (
  id VARCHAR(60) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  category ENUM('starters', 'mains', 'desserts', 'beverages') NOT NULL,
  description VARCHAR(300) NOT NULL,
  ingredients JSON NOT NULL,
  dietary JSON NOT NULL,
  price DECIMAL(7, 2) NOT NULL,
  image VARCHAR(500) NOT NULL DEFAULT '',
  available BOOLEAN NOT NULL DEFAULT TRUE,
  is_special BOOLEAN NOT NULL DEFAULT FALSE,
  spicy BOOLEAN NOT NULL DEFAULT FALSE,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_menu_items_name (name),
  CONSTRAINT chk_menu_items_price CHECK (price > 0 AND price <= 500)
) ENGINE = InnoDB;

CREATE TABLE restaurant_tables (
  id TINYINT UNSIGNED PRIMARY KEY,
  label VARCHAR(10) NOT NULL,
  seats TINYINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_restaurant_tables_label (label),
  CONSTRAINT chk_restaurant_tables_seats CHECK (seats BETWEEN 1 AND 20)
) ENGINE = InnoDB;

CREATE TABLE closures (
  closed_date DATE PRIMARY KEY,
  reason VARCHAR(100) NOT NULL
) ENGINE = InnoDB;

CREATE TABLE orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  guest_token CHAR(32) NULL,
  type ENUM('delivery', 'pickup') NOT NULL,
  status ENUM('pending', 'preparing', 'ready', 'delivered', 'cancelled') NOT NULL DEFAULT 'pending',
  customer_name VARCHAR(80) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  customer_email VARCHAR(254) NOT NULL,
  delivery_address VARCHAR(200) NOT NULL DEFAULT '',
  notes VARCHAR(300) NOT NULL DEFAULT '',
  subtotal DECIMAL(8, 2) NOT NULL,
  delivery_fee DECIMAL(6, 2) NOT NULL,
  tax DECIMAL(8, 2) NOT NULL,
  total DECIMAL(8, 2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_orders_user (user_id),
  KEY idx_orders_guest (guest_token),
  KEY idx_orders_status (status),
  KEY idx_orders_created (created_at),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 1001;

CREATE TABLE order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  menu_item_id VARCHAR(60) NULL,
  name VARCHAR(60) NOT NULL,
  price DECIMAL(7, 2) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_order_items_line (order_id, menu_item_id),
  CONSTRAINT chk_order_items_quantity CHECK (quantity BETWEEN 1 AND 20),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_menu FOREIGN KEY (menu_item_id) REFERENCES menu_items (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE order_status_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  status ENUM('pending', 'preparing', 'ready', 'delivered', 'cancelled') NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_order_status_history_order (order_id, changed_at),
  CONSTRAINT fk_order_status_history_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE feedback (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  name VARCHAR(80) NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(300) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_feedback_order (order_id),
  CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_feedback_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  guest_token CHAR(32) NULL,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  booking_date DATE NOT NULL,
  booking_time TIME NOT NULL,
  party_size TINYINT UNSIGNED NOT NULL,
  table_id TINYINT UNSIGNED NULL,
  special_requests VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('confirmed', 'cancelled') NOT NULL DEFAULT 'confirmed',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_reservations_date (booking_date, booking_time),
  KEY idx_reservations_user (user_id),
  KEY idx_reservations_guest (guest_token),
  CONSTRAINT chk_reservations_party CHECK (party_size BETWEEN 1 AND 12),
  CONSTRAINT fk_reservations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_reservations_table FOREIGN KEY (table_id) REFERENCES restaurant_tables (id)
) ENGINE = InnoDB AUTO_INCREMENT = 2001;

-- One row per table per half hour. The primary key makes it impossible to book the same table twice.
CREATE TABLE reservation_slots (
  table_id TINYINT UNSIGNED NOT NULL,
  slot_date DATE NOT NULL,
  slot_time TIME NOT NULL,
  reservation_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (table_id, slot_date, slot_time),
  KEY idx_reservation_slots_reservation (reservation_id),
  CONSTRAINT fk_reservation_slots_table FOREIGN KEY (table_id) REFERENCES restaurant_tables (id),
  CONSTRAINT fk_reservation_slots_reservation FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  guest_token CHAR(32) NULL,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  event_type ENUM('birthday', 'corporate', 'anniversary', 'other') NOT NULL,
  event_date DATE NOT NULL,
  start_time TIME NOT NULL,
  guest_count SMALLINT UNSIGNED NOT NULL,
  requirements VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('pending', 'confirmed', 'cancelled') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_events_date (event_date, start_time),
  KEY idx_events_user (user_id),
  KEY idx_events_guest (guest_token),
  CONSTRAINT chk_events_guests CHECK (guest_count BETWEEN 10 AND 60),
  CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB AUTO_INCREMENT = 3001;

-- Events use the private dining room, so only one event can hold each half hour.
CREATE TABLE event_slots (
  slot_date DATE NOT NULL,
  slot_time TIME NOT NULL,
  event_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (slot_date, slot_time),
  KEY idx_event_slots_event (event_id),
  CONSTRAINT fk_event_slots_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  guest_token CHAR(32) NULL,
  title VARCHAR(80) NOT NULL,
  message VARCHAR(300) NOT NULL,
  link VARCHAR(120) NOT NULL DEFAULT '',
  source ENUM('customer', 'restaurant') NOT NULL DEFAULT 'customer',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifications_user (user_id, created_at),
  KEY idx_notifications_guest (guest_token, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  expires INT UNSIGNED NOT NULL,
  data MEDIUMTEXT COLLATE utf8mb4_bin,
  PRIMARY KEY (session_id)
) ENGINE = InnoDB;
