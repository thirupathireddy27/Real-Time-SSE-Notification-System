const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());

// Helper to keep track of connected clients
// clients = { userId: { responseConfig, channels: [] } }
// Actually, since one user might have multiple connections (tabs), maybe a list?
// Or just simpler:
// clients = [ { id, res, userId, channels } ]
let clients = [];

// Health check
app.get('/health', async (req, res) => {
    try {
        await db.query('SELECT 1');
        res.status(200).send('OK');
    } catch (err) {
        console.error('Health check failed', err);
        res.status(500).send('Unhealthy');
    }
});

// 5. Publish Event
app.post('/api/events/publish', async (req, res) => {
    const { channel, eventType, payload } = req.body;

    if (!channel || !eventType || !payload) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        // Persist event
        const result = await db.query(
            'INSERT INTO events (channel, event_type, payload) VALUES ($1, $2, $3) RETURNING *',
            [channel, eventType, payload]
        );
        const newEvent = result.rows[0];

        // Notify subscribers
        const eventString = `id: ${newEvent.id}\nevent: ${newEvent.event_type}\ndata: ${JSON.stringify(newEvent.payload)}\n\n`;

        clients.forEach(client => {
            if (client.channels.includes(channel)) {
                // Verify subscription exists in DB?
                // Requirement 11 says "The system must check that the user is subscribed to these channels in the user_subscriptions table."
                // We can check this at connection time or broadcast time.
                // Checking at connection time is more efficient for the loop.
                // If we check at broadcast time, we need to query DB for every client? That's slow.
                // Let's rely on the list of channels established at connection time,
                // which should be validated against the DB *at* connection time.
                client.res.write(eventString);
            }
        });

        res.status(202).send();
    } catch (err) {
        console.error('Error publishing event', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 6. Subscribe
app.post('/api/events/channels/subscribe', async (req, res) => {
    const { userId, channel } = req.body;

    if (!userId || !channel) {
        return res.status(400).json({ error: 'Missing userId or channel' });
    }

    try {
        await db.query(
            'INSERT INTO user_subscriptions (user_id, channel) VALUES ($1, $2) ON CONFLICT (user_id, channel) DO NOTHING',
            [userId, channel]
        );
        res.status(201).json({ status: 'subscribed', userId, channel });
    } catch (err) {
        console.error('Error subscribing', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 7. Unsubscribe
app.post('/api/events/channels/unsubscribe', async (req, res) => {
    const { userId, channel } = req.body;

    if (!userId || !channel) {
        return res.status(400).json({ error: 'Missing userId or channel' });
    }

    try {
        await db.query(
            'DELETE FROM user_subscriptions WHERE user_id = $1 AND channel = $2',
            [userId, channel]
        );
        // Also remove channel from active client connections for this user?
        // The requirement doesn't explicitly say we must disconnect them immediately from that channel on the live stream,
        // but it's good practice. However, adhering strictly to "Stream events... Client specifies which channels to listen to"
        // The client asked for specific channels in the GET request.
        // If they unsubscribe via POST, should the GET stream stop receiving them?
        // "Users must only receive events for channels they are actively subscribed to"
        // So yes, we should probably filter.
        // We can update the local client object.
        clients.forEach(client => {
            if (client.userId == userId) {
                client.channels = client.channels.filter(c => c !== channel);
            }
        });

        res.status(200).json({ status: 'unsubscribed', userId, channel });
    } catch (err) {
        console.error('Error unsubscribing', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 12. History
app.get('/api/events/history', async (req, res) => {
    const { channel, afterId, limit = 50 } = req.query;

    if (!channel) {
        return res.status(400).json({ error: 'Missing channel' });
    }

    try {
        let query = 'SELECT * FROM events WHERE channel = $1';
        const params = [channel];
        let paramIndex = 2;

        if (afterId) {
            query += ` AND id > $${paramIndex}`;
            params.push(afterId);
            paramIndex++;
        }

        query += ` ORDER BY id ASC LIMIT $${paramIndex}`;
        params.push(limit);

        const result = await db.query(query, params);

        // Format keys to camelCase for response if needed? 
        // Requirement example shows "createdAt": "...", "eventType": "..."
        // DB has created_at, event_type.
        const formattedEvents = result.rows.map(row => ({
            id: row.id,
            channel: row.channel,
            eventType: row.event_type,
            payload: row.payload,
            createdAt: row.created_at
        }));

        res.status(200).json({ events: formattedEvents });
    } catch (err) {
        console.error('Error fetching history', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 8, 9, 10, 11. SSE Stream
app.get('/api/events/stream', async (req, res) => {
    const { userId, channels } = req.query;
    const lastEventId = req.headers['last-event-id'];

    if (!userId || !channels) {
        return res.status(400).send('Missing userId or channels');
    }

    const requestedChannels = channels.split(',');

    // Verify subscriptions
    try {
        const subResult = await db.query(
            'SELECT channel FROM user_subscriptions WHERE user_id = $1 AND channel = ANY($2)',
            [userId, requestedChannels]
        );
        const validChannels = subResult.rows.map(r => r.channel);

        // Only listen to valid channels
        if (validChannels.length === 0) {
            // If no valid subscriptions, maybe just close or keep open with no events?
            // Requirement 11 says "The system must check that the user is subscribed...".
            // We'll proceed with validChannels.
        }

        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
        });

        const clientId = Date.now();
        const newClient = {
            id: clientId,
            res,
            userId,
            channels: validChannels
        };
        clients.push(newClient);

        // 10. Replay
        if (lastEventId) {
            // Fetch missed events for validChannels
            const replayResult = await db.query(
                'SELECT * FROM events WHERE channel = ANY($1) AND id > $2 ORDER BY id ASC',
                [validChannels, lastEventId]
            );

            replayResult.rows.forEach(row => {
                const eventString = `id: ${row.id}\nevent: ${row.event_type}\ndata: ${JSON.stringify(row.payload)}\n\n`;
                res.write(eventString);
            });
        }

        // 9. Heartbeat
        const heartbeatInterval = setInterval(() => {
            res.write(': heartbeat\n\n');
        }, 30000);

        req.on('close', () => {
            clearInterval(heartbeatInterval);
            clients = clients.filter(c => c.id !== clientId);
        });

    } catch (err) {
        console.error('Error starting stream', err);
        if (!res.headersSent) {
            res.status(500).send('Internal server error');
        }
    }
});


app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
