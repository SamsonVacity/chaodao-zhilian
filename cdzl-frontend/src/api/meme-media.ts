/** Only private meme media uses the authenticated request client. Template previews stay public. */
export async function loadMemeMedia(url: string, signal: AbortSignal): Promise<Blob> {
  const match = /^\/api\/v1(\/memes\/assets\/[a-zA-Z0-9_-]+\.(?:png|gif|webp|jpe?g))$/.exec(url)
  if (!match || match[0] !== url) throw new TypeError('无效的表情文件地址')
  signal.throwIfAborted()
  const { default: request } = await import('./request')
  signal.throwIfAborted()
  const response: unknown = await request.get(match[1], { responseType: 'blob', signal })
  signal.throwIfAborted()
  return memeImageBlob(response)
}

export function memeImageBlob(response: unknown): Blob {
  const image = response instanceof Blob ? response :
    response && typeof response === 'object' && 'data' in response ? response.data : null
  if (!(image instanceof Blob) || !image.size || !/^image\/(png|gif|webp|jpeg)$/i.test(image.type)) {
    throw new TypeError('未收到有效的表情图片')
  }
  return image
}
