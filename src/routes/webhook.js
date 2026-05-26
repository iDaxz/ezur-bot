const express = require('express')
const router = express.Router()
const twilio = require('twilio')
const { procesarMensaje, limpiarConversacion } = require('../services/claude')

// Límite de mensajes por número de teléfono
const limitesMensajes = {}
const LIMITE_MENSAJES_POR_HORA = 30
const LIMITE_TAMANO_MENSAJE = 5000 // caracteres

function verificarLimite(numeroCliente) {
  const ahora = Date.now()
  const unaHora = 60 * 60 * 1000

  if (!limitesMensajes[numeroCliente]) {
    limitesMensajes[numeroCliente] = {
      contador: 0,
      desde: ahora
    }
  }

  const limite = limitesMensajes[numeroCliente]

  // Reiniciamos el contador cada hora
  if (ahora - limite.desde > unaHora) {
    limite.contador = 0
    limite.desde = ahora
  }

  limite.contador++

  if (limite.contador > LIMITE_MENSAJES_POR_HORA) {
    console.log(`⚠️ Rate limit alcanzado para ${numeroCliente}`)
    return false
  }

  return true
}

// ── ENVIAR MENSAJE ─────────────────────────────
async function enviarMensaje(numeroCliente, texto) {
  const client = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  )
  await client.messages.create({
    from: process.env.TWILIO_WHATSAPP_NUMBER,
    to: numeroCliente,
    body: texto
  })
}

// ── WEBHOOK ────────────────────────────────────
router.post('/webhook', async (req, res) => {
  // 1 — Verificamos que el mensaje viene de Twilio
  const twilioSignature = req.headers['x-twilio-signature']
  const url = `${process.env.SERVER_URL}/webhook`

  const esValido = twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN,
    twilioSignature,
    url,
    req.body
  )

  if (!esValido) {
    console.log('⛔ Petición no válida — no viene de Twilio')
    return res.status(403).send('Forbidden')
  }

  const mensaje = req.body.Body
  const numeroCliente = req.body.From

  // 2 — Validamos tamaño del mensaje
  if (!mensaje || mensaje.length > LIMITE_TAMANO_MENSAJE) {
    console.log(`⚠️ Mensaje inválido de ${numeroCliente}`)
    res.set('Content-Type', 'text/xml')
    return res.send(`<Response><Message>Lo sentimos, mensaje demasiado largo. Por favor resume tu consulta 😊</Message></Response>`)
  }

  // 3 — Verificamos rate limit
  if (!verificarLimite(numeroCliente)) {
    res.set('Content-Type', 'text/xml')
    return res.send(`<Response><Message>Has enviado demasiados mensajes. Por favor espera un momento o llámanos al +34 698 321 018 📞</Message></Response>`)
  }

  console.log(`💬 Mensaje de ${numeroCliente}: ${mensaje}`)

  try {
    const resultado = await procesarMensaje(numeroCliente, mensaje, enviarMensaje)

    res.set('Content-Type', 'text/xml')
    res.send(`<Response><Message>${resultado.mensaje}</Message></Response>`)

  } catch (error) {
    console.error('Error en webhook:', error)
    res.set('Content-Type', 'text/xml')
    res.send(`<Response><Message>Lo sentimos, tuvimos un problema técnico. Contáctanos al +34 698 321 018 📞</Message></Response>`)
  }
})

module.exports = router