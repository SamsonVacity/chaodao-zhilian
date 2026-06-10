import { io, Socket } from 'socket.io-client'

class WebSocketManager {
  private static instance: WebSocketManager
  private sockets: Map<string, Socket> = new Map()

  private constructor() {}

  static getInstance(): WebSocketManager {
    if (!WebSocketManager.instance) {
      WebSocketManager.instance = new WebSocketManager()
    }
    return WebSocketManager.instance
  }

  connect(namespace: string, token?: string): Socket {
    const existing = this.sockets.get(namespace)
    if (existing) {
      // 如果缓存的 socket 仍然活跃，直接复用
      if (existing.active) {
        return existing
      }
      // socket 已断开且不会自动重连，清理后重建
      existing.removeAllListeners()
      existing.disconnect()
      this.sockets.delete(namespace)
    }

    const socket = io(`${window.location.origin}${namespace}`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    })

    socket.on('connect', () => {
      console.log(`WebSocket connected to ${namespace}`)
    })

    socket.on('disconnect', (reason) => {
      console.log(`WebSocket disconnected from ${namespace}: ${reason}`)
      // 服务端主动断开或连接异常时，清理缓存允许重建
      if (reason === 'io server disconnect' || reason === 'transport close' || reason === 'transport error') {
        socket.removeAllListeners()
        this.sockets.delete(namespace)
      }
    })

    socket.on('connect_error', (error) => {
      console.error(`WebSocket connection error to ${namespace}:`, error.message)
    })

    this.sockets.set(namespace, socket)
    return socket
  }

  disconnect(namespace: string) {
    const socket = this.sockets.get(namespace)
    if (socket) {
      socket.removeAllListeners()
      socket.disconnect()
      this.sockets.delete(namespace)
    }
  }

  disconnectAll() {
    this.sockets.forEach((socket) => {
      socket.removeAllListeners()
      socket.disconnect()
    })
    this.sockets.clear()
  }
}

export const wsManager = WebSocketManager.getInstance()
