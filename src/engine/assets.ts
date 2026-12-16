import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'

export const manager = new THREE.LoadingManager()
const texLoader = new THREE.TextureLoader(manager)
const gltfLoader = new GLTFLoader(manager)
const rgbeLoader = new RGBELoader(manager)

export const isMobile =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ||
    Math.min(window.innerWidth, window.innerHeight) < 600)

const texCache = new Map<string, Promise<THREE.Texture>>()
export function loadTexture(url: string, srgb = false): Promise<THREE.Texture> {
  const key = url + (srgb ? '|srgb' : '')
  let p = texCache.get(key)
  if (!p) {
    p = texLoader.loadAsync(url).then((t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 8
      return t
    })
    texCache.set(key, p)
  }
  return p
}

export interface PBRSet {
  map?: THREE.Texture
  normalMap?: THREE.Texture
  roughnessMap?: THREE.Texture
}

const setCache = new Map<string, Promise<PBRSet>>()
/** Poly Haven (CC0) texture set — diff / nor / rough, 1k webp. */
export function loadPBR(name: string, withDiffuse = true): Promise<PBRSet> {
  const key = name + withDiffuse
  let p = setCache.get(key)
  if (!p) {
    const base = `/assets/tex/${name}/`
    p = Promise.all([
      withDiffuse ? loadTexture(base + 'diff.webp', true).catch(() => undefined) : Promise.resolve(undefined),
      loadTexture(base + 'nor.webp').catch(() => undefined),
      loadTexture(base + 'rough.webp').catch(() => undefined),
    ]).then(([map, normalMap, roughnessMap]) => ({ map, normalMap, roughnessMap }))
    setCache.set(key, p)
  }
  return p
}

/** Clone a PBR set with a given repeat (images are shared, only UV transform differs). */
export function repeatSet(set: PBRSet, rx: number, ry: number, rot = 0): PBRSet {
  const c = (t?: THREE.Texture) => {
    if (!t) return undefined
    const n = t.clone()
    n.repeat.set(rx, ry)
    n.rotation = rot
    n.needsUpdate = true
    return n
  }
  return { map: c(set.map), normalMap: c(set.normalMap), roughnessMap: c(set.roughnessMap) }
}

const gltfCache = new Map<string, Promise<GLTF>>()
export function loadModel(name: string): Promise<GLTF> {
  let p = gltfCache.get(name)
  if (!p) {
    p = gltfLoader.loadAsync(`/assets/models/${name}.glb`)
    gltfCache.set(name, p)
  }
  return p
}

/** Clone a cached model scaled so that its largest horizontal size (or height) matches the target. */
export async function placeModel(
  name: string,
  opts: { width?: number; height?: number; depth?: number },
): Promise<THREE.Object3D> {
  const g = await loadModel(name)
  const obj = g.scene.clone(true)
  const box = new THREE.Box3().setFromObject(obj)
  const size = box.getSize(new THREE.Vector3())
  let s = 1
  if (opts.width) s = opts.width / Math.max(size.x, 1e-3)
  else if (opts.depth) s = opts.depth / Math.max(size.z, 1e-3)
  else if (opts.height) s = opts.height / Math.max(size.y, 1e-3)
  obj.scale.setScalar(s)
  // re-centre on x/z, sit on y = 0
  const center = box.getCenter(new THREE.Vector3())
  obj.position.set(-center.x * s, -box.min.y * s, -center.z * s)
  const wrap = new THREE.Group()
  wrap.add(obj)
  wrap.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) {
      m.castShadow = true
      m.receiveShadow = true
    }
  })
  return wrap
}

const hdrCache = new Map<string, Promise<THREE.DataTexture>>()
export function loadHDR(url: string): Promise<THREE.DataTexture> {
  let p = hdrCache.get(url)
  if (!p) {
    p = rgbeLoader.loadAsync(url).then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping
      return t
    })
    hdrCache.set(url, p)
  }
  return p
}

/** Wait for the web fonts used on canvas signage. */
export async function fontsReady() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('600 120px "Cormorant Garamond"'),
        document.fonts.load('500 40px "Manrope"'),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ])
  } catch {
    /* fall back to system serif */
  }
}
