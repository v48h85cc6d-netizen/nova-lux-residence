import type { Director } from '../engine/Director'

let instance: Director | null = null
export const setDirector = (d: Director | null) => {
  instance = d
}
export const director = () => instance
