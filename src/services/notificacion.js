const twilio = require('twilio')
const { enviarEmailTio } = require('./email')

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
)

async function notificarTio(historial, numeroCliente, esCompleta) {
  try {
    const conversacionTexto = historial
      .map(msg => `${msg.role === 'user' ? '👤 Cliente' : '🤖 Ezzy'}: ${msg.content}`)
      .join('\n\n')

    const estado = esCompleta
      ? '✅ COTIZACIÓN COMPLETA'
      : '⚠️ COTIZACIÓN PARCIAL — cliente no terminó la conversación'

    const mensaje = `🚛 *NUEVA SOLICITUD EZUR*
━━━━━━━━━━━━━━━━━━━━
${estado}
📱 Cliente: ${numeroCliente}
⏰ Fecha: ${new Date().toLocaleString('es-ES')}
━━━━━━━━━━━━━━━━━━━━

📋 *CONVERSACIÓN:*

${conversacionTexto}

━━━━━━━━━━━━━━━━━━━━
${esCompleta
  ? '⚡ Contacta al cliente en menos de 24 horas'
  : '💡 El cliente no completó la cotización. Puedes contactarle si lo consideras oportuno.'
}`

    // Enviamos WhatsApp y email al mismo tiempo
    await Promise.all([
      client.messages.create({
        from: process.env.TWILIO_WHATSAPP_NUMBER,
        to: `whatsapp:${process.env.NUMERO_TIO}`,
        body: mensaje
      }),
      enviarEmailTio(historial, numeroCliente, esCompleta)
    ])

    console.log(`✅ Notificación enviada — WhatsApp + Email`)
    return true

  } catch (error) {
    console.error('Error enviando notificación:', error)
    return false
  }
}

module.exports = { notificarTio }