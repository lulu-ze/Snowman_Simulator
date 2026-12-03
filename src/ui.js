import { CONFIG } from './config.js'

export function createUI({ onToggleSnow, onCycleTime, onReset }) {
  let snow = CONFIG.snowflakes.enabled
  let sound = CONFIG.audio.sound
  let music = CONFIG.audio.music
  let helpOpen = false

  const panel = document.createElement('aside')
  panel.id = 'panel'
  panel.innerHTML = '<h1>Snowman</h1>'

  const helpButton = addButton(panel, 'Help')
  const snowButton = addButton(panel, '')
  const timeButton = addButton(panel, '')
  const resetButton = addButton(panel, 'Reset')
  const soundButton = addButton(panel, '')
  const musicButton = addButton(panel, '')

  const help = document.createElement('div')
  help.id = 'help'
  const card = document.createElement('div')
  card.id = 'help-card'
  const heading = document.createElement('h2')
  heading.textContent = CONFIG.help.title
  card.appendChild(heading)
  for (const line of CONFIG.help.lines) {
    const paragraph = document.createElement('p')
    paragraph.textContent = line
    card.appendChild(paragraph)
  }
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = CONFIG.help.close
  card.appendChild(closeButton)
  help.appendChild(card)

  const ballMenu = document.createElement('div')
  ballMenu.id = 'ball-menu'
  ballMenu.addEventListener('contextmenu', (event) => event.preventDefault())
  ballMenu.addEventListener('pointerdown', (event) => event.stopPropagation())
  document.body.append(panel, help, ballMenu)

  let onBallAction = () => {}

  function closeBallMenu() {
    ballMenu.classList.remove('open')
    ballMenu.replaceChildren()
  }

  function showBallMenu(x, y, actions, onPick) {
    closeBallMenu()
    if (!actions.length) return
    onBallAction = onPick
    for (const action of actions) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = action.label
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        const pick = onBallAction
        closeBallMenu()
        pick(action.id)
      })
      ballMenu.appendChild(button)
    }
    ballMenu.classList.add('open')
    ballMenu.style.left = `${x}px`
    ballMenu.style.top = `${y}px`
    const bounds = ballMenu.getBoundingClientRect()
    if (bounds.right > window.innerWidth - 8) {
      ballMenu.style.left = `${Math.max(8, x - bounds.width)}px`
    }
    if (bounds.bottom > window.innerHeight - 8) {
      ballMenu.style.top = `${Math.max(8, y - bounds.height)}px`
    }
  }

  window.addEventListener('pointerdown', (event) => {
    if (!ballMenu.classList.contains('open')) return
    if (ballMenu.contains(event.target)) return
    closeBallMenu()
  })

  function paint() {
    snowButton.textContent = `Snowflakes: ${snow ? 'On' : 'Off'}`
    snowButton.dataset.on = String(snow)
    soundButton.textContent = `Sound: ${sound ? 'On' : 'Off'}`
    soundButton.dataset.on = String(sound)
    musicButton.textContent = `Music: ${music ? 'On' : 'Off'}`
    musicButton.dataset.on = String(music)
    help.classList.toggle('open', helpOpen)
  }

  function setTime(mode) {
    timeButton.textContent = `Time: ${mode.label}`
  }

  helpButton.addEventListener('click', () => {
    helpOpen = true
    paint()
    helpButton.blur()
  })
  closeButton.addEventListener('click', () => {
    helpOpen = false
    paint()
  })
  help.addEventListener('pointerdown', (event) => {
    if (event.target !== help) return
    helpOpen = false
    paint()
  })
  snowButton.addEventListener('click', () => {
    snow = !snow
    onToggleSnow(snow)
    paint()
    snowButton.blur()
  })
  timeButton.addEventListener('click', () => {
    setTime(onCycleTime())
    timeButton.blur()
  })
  resetButton.addEventListener('click', () => {
    onReset()
    resetButton.blur()
  })
  soundButton.addEventListener('click', () => {
    sound = !sound
    paint()
    soundButton.blur()
  })
  musicButton.addEventListener('click', () => {
    music = !music
    paint()
    musicButton.blur()
  })

  paint()

  return {
    isHelpOpen: () => helpOpen,
    setTime,
    applyDefaults(mode) {
      snow = CONFIG.snowflakes.enabled
      sound = CONFIG.audio.sound
      music = CONFIG.audio.music
      helpOpen = false
      closeBallMenu()
      setTime(mode)
      paint()
    },
    showBallMenu,
    closeBallMenu,
    isPopupOpen: () => ballMenu.classList.contains('open'),
  }
}

function addButton(panel, label) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  panel.appendChild(button)
  return button
}
