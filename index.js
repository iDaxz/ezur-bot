require('dotenv').config()
const express = require('express')
const webhookRouter = require('./src/routes/webhook')

const app = express()

app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Conectamos las rutas del webhook
app.use('/', webhookRouter)

// Ruta de prueba
app.get('/', (req, res) => {
  res.send('🚛 EZUR Bot funcionando correctamente')
})

const PORT = process.env.PORT || 3000

app.listen(PORT, () => {
  console.log(`Servidor EZUR Bot corriendo en puerto ${PORT}`)
})