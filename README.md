# Real-Time SSE Notification System

A robust, containerized real-time notification service built with Node.js, Express, PostgreSQL, and Server-Sent Events (SSE). This system supports channel-based subscriptions, event persistence, and reliable event replay for disconnected clients.

## 🚀 Features

- **Real-Time Updates**: Unidirectional data streaming using Server-Sent Events (SSE).
- **Persistent Storage**: All events are stored in PostgreSQL for history and replay.
- **Event Replay**: Automatic recovery of missed messages using `Last-Event-ID`.
- **Channel Subscriptions**: Users can subscribe/unsubscribe to specific topics.
- **Dockerized**: Fully containerized environment with `docker-compose` for easy setup.
- **Health Checks**: Automated health monitoring for App and Database services.

## 🏗️ Architecture

The system follows a layered architecture:

1.  **API Layer (Express.js)**: Handles HTTP requests for publishing events and managing subscriptions.
2.  **SSE Manager**: Manages active client connections and streams data in real-time.
3.  **Data Layer (PostgreSQL)**: Persists `Events` and `UserSubscriptions`.
4.  **Client**: Consumes the SSE stream and handles `Last-Event-ID` for reconnection.

**Data Flow:**
1.  **Publish**: Client POSTs event -> Saved to DB -> Pushed to active subscribers via SSE.
2.  **Stream**: Client connects -> Server checks subscriptions -> streams live events + heartbeats.
3.  **Replay**: Client connects with `Last-Event-ID` -> Server queries DB for missed events -> Streams missed events -> Switches to live mode.

## 🛠️ Tech Stack

- **Language**: Node.js (JavaScript)
- **Framework**: Express.js
- **Database**: PostgreSQL
- **Containerization**: Docker, Docker Compose

## ⚙️ Setup and Execution

### Prerequisites
- Docker & Docker Compose installed.

### 1. Start the Application
Run the following command in the root directory:
```bash
docker-compose up -d --build
```
*This will:*
- Build the Node.js app image.
- Start the PostgreSQL container.
- Run database migration seed scripts (creating tables and initial data).
- Expose the API on port `3000`.

### 2. Verify Services
Check if containers are running:
```bash
docker ps
```
Both `real-timessenotification-app` and `real-timessenotification-db` should be `healthy`.

## 📡 API Endpoints

### 1. Publish Event
Broadcast a message to a specific channel.
- **Endpoint**: `POST /api/events/publish`
- **Body**:
  ```json
  {
    "channel": "news",
    "eventType": "update",
    "payload": { "title": "Breaking News" }
  }
  ```

### 2. Subscribe to Channel
- **Endpoint**: `POST /api/events/channels/subscribe`
- **Body**:
  ```json
  { "userId": 1, "channel": "news" }
  ```

### 3. Unsubscribe from Channel
- **Endpoint**: `POST /api/events/channels/unsubscribe`
- **Body**:
  ```json
  { "userId": 1, "channel": "news" }
  ```

### 4. Stream Events (SSE)
Connect to the real-time stream.
- **Endpoint**: `GET /api/events/stream`
- **Query Params**: `userId=1&channels=news,alerts`
- **Headers**:
  - `Last-Event-ID`: (Optional) ID of the last received event for replay.

### 5. Event History
Fetch past events via API.
- **Endpoint**: `GET /api/events/history`
- **Query Params**: `channel=news&limit=10`

## 🧪 Testing

### Manual Testing (Curl / PowerShell)

**Subscribe User 1:**
```bash
curl -X POST -H "Content-Type: application/json" -d '{"userId": 1, "channel": "test"}' http://localhost:3000/api/events/channels/subscribe
```

**Listen for Events:**
```bash
curl -N "http://localhost:3000/api/events/stream?userId=1&channels=test"
```

**Publish Event:**
```bash
curl -X POST -H "Content-Type: application/json" -d '{"channel": "test", "eventType": "message", "payload": {"msg": "Hello"}}' http://localhost:3000/api/events/publish
```

*Note: For Windows PowerShell, use `Invoke-RestMethod` or `curl.exe` as detailed in `walkthrough.md`.*
