-- Database-per-service: each service owns its schema and no service reads another's tables.
-- (One Postgres container locally to save RAM; in production these can be separate instances.)
CREATE DATABASE identity_db;
CREATE DATABASE inventory_db;
CREATE DATABASE order_db;
CREATE DATABASE payment_db;
CREATE DATABASE notification_db;
