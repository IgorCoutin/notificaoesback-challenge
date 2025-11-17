const express = require('express')
require('dotenv').config()
const postgres = require('@metamodules/postgres')()

const app = express()
const port = process.env.PORT || 4000

// Middleware
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// CORS configuration
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', process.env.FRONTEND_URL || 'http://localhost:3000')
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept')
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200)
  }
  
  next()
})

// Initialize database schema
postgres.query(`
  CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) DEFAULT 'info',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
  )
`)

// Helper function to handle database errors
const handleDatabaseError = (err, res) => {
  console.error('Database error:', err)
  res.status(500).json({ error: 'Erro interno do servidor' })
}

// GET /api/notifications - List all notifications
app.get('/api/notifications', (req, res) => {
  const { is_read, type, limit = 50, offset = 0 } = req.query
  
  let query = 'SELECT * FROM notifications WHERE 1=1'
  const params = []
  let paramIndex = 1
  
  if (is_read !== undefined) {
    query += ` AND is_read = $${paramIndex}`
    params.push(is_read === 'true')
    paramIndex++
  }
  
  if (type) {
    query += ` AND type = $${paramIndex}`
    params.push(type)
    paramIndex++
  }
  
  query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`
  params.push(parseInt(limit), parseInt(offset))
  
  postgres.query(query, params, (err, result) => {
    if (err) {
      return handleDatabaseError(err, res)
    }
    
    // Get total count
    let countQuery = 'SELECT COUNT(*) as total FROM notifications WHERE 1=1'
    const countParams = []
    let countParamIndex = 1
    
    if (is_read !== undefined) {
      countQuery += ` AND is_read = $${countParamIndex}`
      countParams.push(is_read === 'true')
      countParamIndex++
    }
    
    if (type) {
      countQuery += ` AND type = $${countParamIndex}`
      countParams.push(type)
    }
    
    postgres.query(countQuery, countParams, (countErr, countResult) => {
      if (countErr) {
        return handleDatabaseError(countErr, res)
      }
      
      res.json({
        notifications: result.rows,
        total: parseInt(countResult.rows[0].total),
        limit: parseInt(limit),
        offset: parseInt(offset)
      })
    })
  })
})

// GET /api/notifications/:id - Get a specific notification
app.get('/api/notifications/:id', (req, res) => {
  const { id } = req.params
  
  postgres.query('SELECT * FROM notifications WHERE id = $1', [id], (err, result) => {
    if (err) {
      return handleDatabaseError(err, res)
    }
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notificação não encontrada' })
    }
    
    res.json(result.rows[0])
  })
})

// POST /api/notifications - Create a new notification
app.post('/api/notifications', (req, res) => {
  const { title, message, type = 'info' } = req.body
  
  if (!title || !message) {
    return res.status(400).json({ error: 'Título e mensagem são obrigatórios' })
  }
  
  const validTypes = ['info', 'success', 'warning', 'error']
  if (!validTypes.includes(type)) {
    return res.status(400).json({ error: 'Tipo inválido. Use: info, success, warning ou error' })
  }
  
  postgres.query(
    'INSERT INTO notifications (title, message, type) VALUES ($1, $2, $3) RETURNING *',
    [title, message, type],
    (err, result) => {
      if (err) {
        return handleDatabaseError(err, res)
      }
      
      res.status(201).json(result.rows[0])
    }
  )
})

// PUT /api/notifications/:id - Update a notification
app.put('/api/notifications/:id', (req, res) => {
  const { id } = req.params
  const { title, message, type, is_read } = req.body
  
  const updates = []
  const params = []
  let paramIndex = 1
  
  if (title !== undefined) {
    updates.push(`title = $${paramIndex}`)
    params.push(title)
    paramIndex++
  }
  
  if (message !== undefined) {
    updates.push(`message = $${paramIndex}`)
    params.push(message)
    paramIndex++
  }
  
  if (type !== undefined) {
    const validTypes = ['info', 'success', 'warning', 'error']
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Tipo inválido. Use: info, success, warning ou error' })
    }
    updates.push(`type = $${paramIndex}`)
    params.push(type)
    paramIndex++
  }
  
  if (is_read !== undefined) {
    updates.push(`is_read = $${paramIndex}`)
    params.push(is_read)
    paramIndex++
  }
  
  if (updates.length === 0) {
    return res.status(400).json({ error: 'Nenhum campo para atualizar' })
  }
  
  updates.push(`updated_at = NOW()`)
  params.push(id)
  
  const query = `UPDATE notifications SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`
  
  postgres.query(query, params, (err, result) => {
    if (err) {
      return handleDatabaseError(err, res)
    }
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notificação não encontrada' })
    }
    
    res.json(result.rows[0])
  })
})

// PUT /api/notifications/:id/read - Mark notification as read
app.put('/api/notifications/:id/read', (req, res) => {
  const { id } = req.params
  
  postgres.query(
    'UPDATE notifications SET is_read = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *',
    [id],
    (err, result) => {
      if (err) {
        return handleDatabaseError(err, res)
      }
      
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada' })
      }
      
      res.json(result.rows[0])
    }
  )
})

// PUT /api/notifications/:id/unread - Mark notification as unread
app.put('/api/notifications/:id/unread', (req, res) => {
  const { id } = req.params
  
  postgres.query(
    'UPDATE notifications SET is_read = FALSE, updated_at = NOW() WHERE id = $1 RETURNING *',
    [id],
    (err, result) => {
      if (err) {
        return handleDatabaseError(err, res)
      }
      
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada' })
      }
      
      res.json(result.rows[0])
    }
  )
})

// DELETE /api/notifications/:id - Delete a notification
app.delete('/api/notifications/:id', (req, res) => {
  const { id } = req.params
  
  postgres.query('DELETE FROM notifications WHERE id = $1 RETURNING *', [id], (err, result) => {
    if (err) {
      return handleDatabaseError(err, res)
    }
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notificação não encontrada' })
    }
    
    res.status(204).send()
  })
})

// GET /api/notifications/stats - Get notification statistics
app.get('/api/notifications/stats', (req, res) => {
  postgres.query(`
    SELECT 
      COUNT(*) as total,
      COUNT(*) FILTER (WHERE is_read = TRUE) as read_count,
      COUNT(*) FILTER (WHERE is_read = FALSE) as unread_count,
      COUNT(*) FILTER (WHERE type = 'info') as info_count,
      COUNT(*) FILTER (WHERE type = 'success') as success_count,
      COUNT(*) FILTER (WHERE type = 'warning') as warning_count,
      COUNT(*) FILTER (WHERE type = 'error') as error_count
    FROM notifications
  `, (err, result) => {
    if (err) {
      return handleDatabaseError(err, res)
    }
    
    res.json(result.rows[0])
  })
})

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.listen(port, () => {
  console.log(`Backend API listening on port ${port}!`)
})
