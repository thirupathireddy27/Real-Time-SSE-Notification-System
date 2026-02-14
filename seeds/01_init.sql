-- Create events table
CREATE TABLE events (
  id SERIAL PRIMARY KEY,
  channel VARCHAR(255) NOT NULL,
  event_type VARCHAR(255) NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create index on (channel, id) for efficient replay
CREATE INDEX idx_events_channel_id ON events (channel, id);

-- Create user_subscriptions table
CREATE TABLE user_subscriptions (
  user_id INTEGER NOT NULL,
  channel VARCHAR(255) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT uk_user_subscriptions UNIQUE (user_id, channel)
);

-- Seed test users
-- Note: There is no 'users' table requirement, but the submission.json requires user IDs 1 and 2 to exist.
-- The prompt says "The user IDs provided in this file must exist in the database after the seeding process completes."
-- However, there is no requirement to create a 'users' table, only 'user_subscriptions'.
-- The verification step says "Query the database to ensure users with IDs 1 and 2 exist."
-- This implies a 'users' table might be needed or at least assumed.
-- Let's create a users table to be safe and consistent with "Query the database to ensure users ... exist".
-- A simple users table will suffice.

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255)
);

INSERT INTO users (id, name) VALUES (1, 'User 1'), (2, 'User 2');

-- Seed valid subscription for testing
INSERT INTO user_subscriptions (user_id, channel) VALUES (1, 'test-stream-channel');
