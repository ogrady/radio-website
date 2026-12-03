import * as marked from 'marked'
import { EventEmitter } from 'events'
import servicesMd from './content/services.md?raw'
import contactMd from './content/contact.md?raw'
import samplesMd from './content/samples.md?raw'
import referencesMd from './content/references.md?raw'

/**
 * @param {number} time
 * @returns {Promise<unknown>}
 */
const delay = (time) => new Promise((resolve) => setTimeout(resolve, time))

export const stations = [
  { label: 'Leistungen', content: await marked.parse(servicesMd) },
  { label: 'Hörproben', content: await marked.parse(samplesMd) },
  { label: 'Referenzen', content: await marked.parse(referencesMd) },
  { label: 'Kontakt', content: await marked.parse(contactMd) },
].map(s => ({
  ...s,
  slug: s.label.toLowerCase() 
}))


const degreePerStation = 360 / stations.length
const minAngle = -180
const maxAngle = 180

/**
 * @param {Element} element
 * @param {MouseEvent} event
 * @returns {number}
 */
function getAngleFromMouse(element, event) {
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;

  let angle = Math.atan2(dy, dx) * (180 / Math.PI); // convert radians to degrees
  angle = angle - 90; // make top = 0 deg
  if (angle < -180) angle += 360;

  return angle;
}

export class Radio extends EventEmitter {
  /** @type {number} */
  #currentStation = 0
  /** @type {number} */
  #currentRotation = 0
  /** @type {null | { x: number, y: number }} */
  #dragInfo = null

  get speaker () { return /** @type {HTMLElement} */ (document.getElementById('radio-speaker')) }
  get knob () { return /** @type {HTMLElement} */ (document.getElementById('knob-indicator-container')) }
  get indicatorContainer () { return /** @type {HTMLElement} */ (document.getElementById('knob-indicator-container')) }
  get indicator () { return /** @type {HTMLElement} */ (document.getElementById('wave-indicator')) }
  get waveBand () { return /** @type {HTMLElement} */ (document.querySelector('.wave-band')) }
  get stationIndicators () { return /** @type {HTMLElement} */ (document.querySelector('.station-indicators')) }

  constructor () {
    super()
    this.#init()
    this.#updateDisplay()
  }

  /**
   * @param {number} index
   * @returns {Promise<void>}
   */
  async #setStation(index) {
    const stationCount = stations.length
    const stationIndex = ((index % stationCount) + stationCount) % stationCount
    this.#currentStation = stationIndex
    // Animate knob: turn the shortest way and accumulate rotation (allows full 360°)
    const targetAngle = degreePerStation * stationIndex
    const currentAngle = this.#currentRotation
    let delta = (((targetAngle - currentAngle) % 360) + 360) % 360
    if (delta > 180) delta -= 360
    this.#currentRotation = currentAngle + delta
    this.knob.style.transform = `rotate(${this.#currentRotation}deg)`
    await this.#updateDisplay()
    history.pushState(null, "", `#${stations[stationIndex].slug}`);
    this.emit('station-changed', stationIndex, stations[stationIndex])
  }

  /**
   * @returns {Promise<void>}
   */
  async #updateDisplay () {
    // Animate speaker text
    this.speaker.style.opacity = '0.9'
    await delay(150)
    this.speaker.innerHTML = stations[this.#currentStation].content
    this.speaker.style.opacity = '1'

    // Animate indicator position
    const bandWidth = this.waveBand.offsetWidth
    const padding = 60 // matches .wave-band padding
    const usableWidth = bandWidth - 2 * padding
    const percent = this.#currentStation / (stations.length - 1)
    const left = padding + percent * usableWidth
    this.indicator.style.left = `${left}px`

    // Create labels
    stations.forEach((station, index) => {
      const label = document.createElement('div')
      label.className = 'wave-label'
      const percent = index / (stations.length - 1)
      const left = padding + percent * usableWidth

      label.style.left = `${left}px`
      label.textContent = station.label

      // Make labels clickable
      label.style.cursor = 'pointer'
      label.addEventListener('click', () => this.#setStation(index))

      this.waveBand.appendChild(label)
    })
  }

  #init () {
    // Cleanup old labels if re-run
    document.querySelectorAll('.wave-label').forEach(el => el.remove())

    const offsetX = (this.knob.clientWidth - this.knob.offsetWidth) / 2;
    const offsetY = (this.knob.clientHeight - this.knob.offsetHeight) / 2;

    this.stationIndicators.style.left = `${offsetX}px`;
    this.stationIndicators.style.top = `${offsetY}px`;


    for (let i = 0; i < stations.length; i++) {
      const indicator = document.createElement('div');
      const angle = (360 / stations.length) * i;
      indicator.style.transform = `rotate(${angle}deg) translateY(-80px)`;
      this.stationIndicators.appendChild(indicator);
    }

    // Register listeners
    document.addEventListener('mousemove', e => {
      if (!this.#dragInfo) return
      const angle = getAngleFromMouse(this.knob, e);
      const clamped = Math.max(minAngle, Math.min(maxAngle, angle));
      const index = Math.floor((clamped - minAngle) / degreePerStation);
      this.#setStation(index)
    })

    this.knob.addEventListener('mousedown', (e) => {
      this.#dragInfo = {x: e.clientX, y: e.clientY}
      document.body.style.cursor = 'grabbing'
    })

    document.addEventListener('mouseup', e => {
      if (!this.#dragInfo) return
      if (e.clientX === this.#dragInfo.x && e.clientY === this.#dragInfo.y) {
        // "click". Don't use click handler, or we will handle the event twice
        this.#setStation((this.#currentStation + 1) % stations.length )
      } else {
        document.body.style.cursor = 'default'
      }
      this.#dragInfo = null
  })
  }

  /**
   * @returns {Promise<void>}
   */
  async loadStationFromHash() {
    const hash = window.location.hash.replace("#", "")
    const index = stations.findIndex(station => station.slug === hash)
    await this.#setStation(index >= 0 ? index : 0)
  }
}
