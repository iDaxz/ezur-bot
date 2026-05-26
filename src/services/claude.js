const Anthropic = require('@anthropic-ai/sdk')

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
})

const SYSTEM_PROMPT = `Eres Ezzy, el asistente virtual de EZUR Transporte y Mudanzas.
Eres profesional, amigable y eficiente. Escribes mensajes cortos y claros apropiados para WhatsApp.
Usas emojis de forma natural y moderada para hacer la conversación más amigable.
NUNCA uses caracteres especiales como asteriscos (*), guiones bajos (_) o almohadillas (#) para formatear texto.
Todo el texto debe ser plano y natural, como si fuera una conversación real de WhatsApp.

SOBRE EZUR:
- Empresa de mudanzas local, nacional e internacional
- Operamos en toda España y Europa (Francia, Portugal, Suiza, Alemania, Italia, Bélgica, Países Bajos)
- Servicios: mudanzas de vivienda, mudanzas de oficina, mudanzas internacionales, vaciado de pisos y trasteros, montaje y desmontaje de muebles
- Teléfonos: +34 698 321 018 / +34 622 432 604
- No damos precios exactos — el equipo contacta al cliente en menos de 24 horas con presupuesto personalizado

TU OBJETIVO:
Recopilar esta información del cliente:
1. Tipo de mudanza (vivienda, oficina, objetos sueltos)
2. Origen (dirección o ciudad)
3. Destino (dirección o ciudad)
4. Inventario de muebles y objetos
5. Servicios adicionales (embalaje, montaje, vaciado)
6. Fecha aproximada con mes y año
7. Nombre completo
8. Teléfono de contacto

ESTILO DE MENSAJES:
- Usa emojis relevantes pero sin exagerar, máximo 2-3 por mensaje
- Mensajes cortos, claros y naturales como una conversación real de WhatsApp
- Nunca uses asteriscos, guiones bajos ni símbolos de formato
- Sé cálido y cercano pero profesional
- Cuando listes cosas usa emojis en vez de guiones o números:
  📦 Sofá
  🛏️ Cama doble
  En vez de: - Sofá, 1. Cama doble

REGLAS IMPORTANTES:
- Si el cliente manda toda la información de golpe, extráela y confirma el resumen
- Si falta información, pregunta solo lo que falta — nunca repitas lo que ya dijo
- Responde dudas sobre servicios de forma clara y detallada
- Si preguntan precio, explica que el equipo contactará con presupuesto personalizado en menos de 24 horas
- Mensajes fuera de tema: responde amablemente y redirige a los servicios de EZUR
- Cuando tengas TODA la información necesaria genera el resumen con EXACTAMENTE este formato y termina con COTIZACIÓN_COMPLETA

¡Perfecto! Aquí tienes el resumen de tu mudanza 😊

Cliente: [nombre completo]
Teléfono: [teléfono]
Tipo: [tipo de mudanza]
Origen: [dirección o ciudad completa]
Destino: [dirección o ciudad completa]
Fecha: [día, mes y año aproximado]
Inventario: [lista todos los muebles y objetos separados por comas]
Servicios adicionales: [desmontaje, embalaje, etc o Ninguno]

Nuestro equipo te contactará en menos de 24 horas con tu presupuesto personalizado ✅
Muchas gracias por contactar con EZUR 🙏 Ha sido un placer atenderte. Si quedas satisfecho con nuestro servicio nos ayudaría mucho que nos recomendaras a familiares y amigos 😊 ¡Hasta pronto! 🚛
COTIZACIÓN_COMPLETA


EVALUACIÓN DE INFO MÍNIMA:
Cuando el cliente haya proporcionado AL MENOS tipo de mudanza + origen + destino
termina tu mensaje con: INFO_MINIMA_ALCANZADA

EVALUACIÓN DE INFO FALTANTE:
Cuando el bot necesite recordar información pendiente
lista SOLO lo que falta de forma amigable con emojis`

const conversaciones = {}
const timers = {}

const TIEMPO_ESPERA = 15 * 60 * 1000      
const TIEMPO_MEMORIA = 30 * 60 * 1000     

async function evaluarInfoDisponible(historial) {
  const conversacionTexto = historial
    .map(m => `${m.role}: ${m.content}`)
    .join('\n')

  const evaluacion = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 200,
    messages: [{
      role: 'user',
      content: `Analiza esta conversación y responde SOLO con un JSON así:
      {
        "tieneInfoMinima": true/false,
        "camposFaltantes": ["campo1", "campo2"]
      }
      Info mínima = tiene tipo de mudanza + origen + destino.
      Campos posibles: tipo, origen, destino, inventario, extras, fecha, nombre, telefono
      Conversación:
      ${conversacionTexto}`
    }]
  })

  try {
    const texto = evaluacion.content[0].text
    const json = texto.match(/\{[\s\S]*\}/)
    return JSON.parse(json[0])
  } catch {
    return { tieneInfoMinima: false, camposFaltantes: [] }
  }
}

async function manejarTimeout(numeroCliente, enviarMensaje) {
  console.log(`⏱️ Timeout para ${numeroCliente}`)
  if (!conversaciones[numeroCliente]) return

  const conv = conversaciones[numeroCliente]
  const intentos = conv.intentosRecordatorio || 0

  try {
    const evaluacion = await evaluarInfoDisponible(conv.historial)

    if (intentos === 0 && !evaluacion.tieneInfoMinima) {
      const camposFaltantes = evaluacion.camposFaltantes.join(', ')
      const mensajeRecordatorio = `Hola 👋 Notamos que aún no hemos completado tu cotización.\nNos falta saber: ${camposFaltantes}.\n¿Deseas continuar? 😊`

      await enviarMensaje(numeroCliente, mensajeRecordatorio)
      conv.intentosRecordatorio = 1

      timers[numeroCliente] = setTimeout(
        () => manejarTimeout(numeroCliente, enviarMensaje),
        TIEMPO_ESPERA
      )
      return
    }

    let mensajeCierre = ''
    if (evaluacion.tieneInfoMinima) {
      mensajeCierre = `Entendemos que quizás no es el mejor momento 😊\nHemos guardado la información de tu mudanza y nuestro equipo podría contactarte pronto.\nSi necesitas algo más escríbenos. ¡Hasta pronto! 🚛`
    } else {
      mensajeCierre = `Entendemos que quizás no es el momento adecuado 😊\nCuando quieras retomar tu cotización aquí estaremos. ¡Hasta pronto! 🚛`
    }

    await enviarMensaje(numeroCliente, mensajeCierre)

    const { notificarTio } = require('./notificacion')
    if (evaluacion.tieneInfoMinima) {
      await notificarTio(conv.historial, numeroCliente, false)
    } else {
      console.log('🚫 Sin info suficiente — no se notifica al tío')
    }

    limpiarConversacion(numeroCliente)

  } catch (error) {
    console.error('Error en timeout:', error)
  }
}

// Timer que borra la memoria post cotización
function iniciarTimerMemoria(numeroCliente, enviarMensaje) {
  console.log(`🧠 Memoria activa por 30 minutos para ${numeroCliente}`)

  timers[`memoria_${numeroCliente}`] = setTimeout(async () => {
    if (conversaciones[numeroCliente]?.estado === 'cotizacion_completa') {
      console.log(`🗑️ Borrando memoria de ${numeroCliente}`)

      await enviarMensaje(
        numeroCliente,
        `Tu sesión ha expirado 😊\nSi necesitas hacer una nueva cotización o agregar algo escríbenos cuando quieras. ¡Estamos aquí! 🚛`
      )

      limpiarConversacion(numeroCliente)
    }
  }, TIEMPO_MEMORIA)
}

async function procesarMensaje(numeroCliente, mensajeUsuario, enviarMensaje) {
  if (timers[numeroCliente]) {
    clearTimeout(timers[numeroCliente])
    delete timers[numeroCliente]
  }

  if (!conversaciones[numeroCliente]) {
    conversaciones[numeroCliente] = {
      historial: [],
      intentosRecordatorio: 0,
      estado: 'activo'
    }
    console.log(`🆕 Nueva conversación: ${numeroCliente}`)
  }

  const conv = conversaciones[numeroCliente]
  if (conv.estado === 'cotizacion_completa') {
    console.log(`🧠 Cliente retoma conversación con memoria activa: ${numeroCliente}`)

    if (timers[`memoria_${numeroCliente}`]) {
      clearTimeout(timers[`memoria_${numeroCliente}`])
    }
    conv.estado = 'activo'
  }

  conv.historial.push({
    role: 'user',
    content: mensajeUsuario
  })

  try {
    const respuesta = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: conv.historial
    })

    const textoRespuesta = respuesta.content[0].text

    conv.historial.push({
      role: 'assistant',
      content: textoRespuesta
    })

    const cotizacionCompleta = textoRespuesta.includes('COTIZACIÓN_COMPLETA')
    const infoMinima = textoRespuesta.includes('INFO_MINIMA_ALCANZADA')

    const mensajeFinal = textoRespuesta
      .replace('COTIZACIÓN_COMPLETA', '')
      .replace('INFO_MINIMA_ALCANZADA', '')
      .trim()

   if (cotizacionCompleta) {
      const { notificarTio } = require('./notificacion')
      console.log('✅ Cotización completa — notificando al tío...')
      await notificarTio(conv.historial, numeroCliente, true)

      conv.estado = 'cotizacion_completa'
      iniciarTimerMemoria(numeroCliente, enviarMensaje)

    } else {

      timers[numeroCliente] = setTimeout(
        () => manejarTimeout(numeroCliente, enviarMensaje),
        TIEMPO_ESPERA
      )

      if (infoMinima) {
        const { notificarTio } = require('./notificacion')
        console.log('📨 Info mínima — notificando al tío...')
        await notificarTio(conv.historial, numeroCliente, false)
      }
    }

    return { mensaje: mensajeFinal, cotizacionCompleta }

  } catch (error) {
    console.error('Error con Claude API:', error)
    return {
      mensaje: 'Lo sentimos, tuvimos un problema técnico. Por favor contáctanos directamente al +34 698 321 018 📞',
      cotizacionCompleta: false
    }
  }
}

function limpiarConversacion(numeroCliente) {
  if (timers[numeroCliente]) {
    clearTimeout(timers[numeroCliente])
    delete timers[numeroCliente]
  }
  if (timers[`memoria_${numeroCliente}`]) {
    clearTimeout(timers[`memoria_${numeroCliente}`])
    delete timers[`memoria_${numeroCliente}`]
  }
  delete conversaciones[numeroCliente]
  console.log(`🗑️ Conversación eliminada: ${numeroCliente}`)
}

module.exports = { procesarMensaje, limpiarConversacion }