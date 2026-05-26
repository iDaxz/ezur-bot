const nodemailer = require('nodemailer')

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
})

// Función que extrae solo el resumen final de la conversación
function extraerResumen(historial) {
  const mensajesEzzy = historial
    .filter(m => m.role === 'assistant')
    .reverse()

  for (const mensaje of mensajesEzzy) {
    if (
      mensaje.content.includes('RESUMEN') ||
      mensaje.content.includes('Origen') ||
      mensaje.content.includes('Destino') ||
      mensaje.content.includes('Tipo')
    ) {
      return mensaje.content
        .replace('COTIZACIÓN_COMPLETA', '')
        .replace('INFO_MINIMA_ALCANZADA', '')
        .trim()
    }
  }

  // Si no encuentra resumen devuelve el último mensaje de Ezzy
  return mensajesEzzy[0]?.content || 'Sin resumen disponible'
}

// Función que extrae el nombre y teléfono del cliente
function extraerDatosCliente(historial) {
  const conversacion = historial
    .map(m => m.content)
    .join(' ')

  // Buscamos nombre en los mensajes de Ezzy
  const todosLosMensajes = historial
    .filter(m => m.role === 'assistant')
    .map(m => m.content)
    .join(' ')

  return { conversacion, todosLosMensajes }
}

// Verificamos si la cotización tiene nombre y apellidos
function tieneDatosCompletos(historial) {
  const { conversacion } = extraerDatosCliente(historial)

  const tieneNombre = historial.some(m =>
    m.role === 'assistant' &&
    (m.content.includes('nombre') || m.content.includes('Nombre')) &&
    m.content.includes(':')
  )

  const textoCompleto = conversacion.toLowerCase()
  const tieneTelefono =
    textoCompleto.includes('+34') ||
    textoCompleto.includes('+51') ||
    /\d{9}/.test(textoCompleto)

  return tieneNombre && tieneTelefono
}

async function enviarEmailTio(historial, numeroCliente, esCompleta) {
  try {
    // Solo enviamos email si la cotización está completa
    if (!esCompleta) {
      console.log('📧 Email no enviado — cotización incompleta')
      return false
    }

    if (!tieneDatosCompletos(historial)) {
      console.log('📧 Email no enviado — faltan nombre o teléfono del cliente')
      return false
    }

    const resumen = extraerResumen(historial)

    // Convertimos el resumen a HTML con formato limpio
    const resumenHTML = resumen
      .split('\n')
      .map(linea => {
        if (!linea.trim()) return ''
        // Negrita para líneas con ":"
        if (linea.includes(':')) {
          const partes = linea.split(':')
          return `<tr>
            <td style="padding:8px 12px;color:#6b7280;font-size:13px;white-space:nowrap;vertical-align:top;">
              ${partes[0].replace(/[*•\-]/g, '').trim()}
            </td>
            <td style="padding:8px 12px;font-size:14px;color:#111827;font-weight:500;">
              ${partes.slice(1).join(':').replace(/\*/g, '').trim()}
            </td>
          </tr>`
        }
        return ''
      })
      .filter(Boolean)
      .join('')

    const html = `
      <div style="font-family:sans-serif;max-width:580px;margin:0 auto;">

        <div style="background:#1558A8;padding:24px;border-radius:10px 10px 0 0;">
          <h2 style="color:#fff;margin:0;font-size:20px;">🚛 EZUR — Nueva Cotización</h2>
          <p style="color:rgba(255,255,255,0.7);margin:6px 0 0 0;font-size:13px;">
            Solicitud recibida via WhatsApp
          </p>
        </div>

        <div style="background:#f9fafb;padding:24px;border:1px solid #e5e7eb;">

          <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:12px 16px;margin-bottom:24px;">
            <p style="margin:0;font-size:13px;color:#065f46;font-weight:600;">
              ✅ Cotización completa — cliente listo para ser contactado
            </p>
          </div>

          <div style="margin-bottom:8px;">
            <p style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#6b7280;margin:0 0 12px;">
              Número de WhatsApp
            </p>
            <p style="font-size:15px;font-weight:700;color:#1558A8;margin:0;">
              ${numeroCliente.replace('whatsapp:', '')}
            </p>
          </div>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#6b7280;margin:0 0 12px;">
            Resumen de la mudanza
          </p>

          <div style="background:#fff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            <table style="width:100%;border-collapse:collapse;">
              ${resumenHTML}
            </table>
          </div>

          <div style="margin-top:24px;padding:16px;background:#eff6ff;border-radius:8px;border:1px solid #bfdbfe;">
            <p style="margin:0;font-size:13px;color:#1e40af;">
              ⚡ <strong>Recuerda contactar al cliente en menos de 24 horas.</strong>
            </p>
          </div>

        </div>

        <div style="background:#111827;padding:16px;border-radius:0 0 10px 10px;text-align:center;">
          <p style="color:rgba(255,255,255,0.35);font-size:12px;margin:0;">
            © 2025 EZUR Transporte y Mudanzas — Asistente automático
          </p>
        </div>

      </div>
    `

    await transporter.sendMail({
      from: `"EZUR Bot" <${process.env.EMAIL_USER}>`,
      to: process.env.EMAIL_TIO,
      subject: `🚛 Nueva cotización EZUR — ${new Date().toLocaleDateString('es-ES')}`,
      html
    })

    console.log('📧 Email enviado correctamente')
    return true

  } catch (error) {
    console.error('Error enviando email:', error)
    return false
  }
}

module.exports = { enviarEmailTio }