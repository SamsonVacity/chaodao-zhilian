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
    if (this.sockets.has(namespace)) {
      return this.sockets.get(namespace)!
    }

    const socket = io(`${window.location.origin}${namespace}`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    })

    socket.on('connect', () => {
      console.log(`WebSocket connected to ${namespace}`)
    })

    socket.on('disconnect', (reason) => {
      console.log(`WebSocket disconnected from ${namespace}: ${reason}`)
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
      socket.disconnect()
      this.sockets.delete(namespace)
    }
  }

  disconnectAll() {
    this.sockets.forEach((socket, namespace) => {
      socket.disconnect()
    })
    this.sockets.clear()
  }
}

export const wsManager = WebSocketManager.getInstance()
