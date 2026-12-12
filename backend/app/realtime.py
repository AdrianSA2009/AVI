"""In-memory registry of open WebSocket connections per conversation.

Single process only: with several workers each one would see just its own connections,
which would need a shared pub/sub (e.g. Redis).
"""

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._rooms: dict[int, dict[WebSocket, int]] = {}

    def add(self, conversation_id: int, websocket: WebSocket, user_id: int) -> None:
        self._rooms.setdefault(conversation_id, {})[websocket] = user_id

    def remove(self, conversation_id: int, websocket: WebSocket) -> None:
        room = self._rooms.get(conversation_id)
        if room is None:
            return
        room.pop(websocket, None)
        if not room:
            del self._rooms[conversation_id]

    def online_users(self, conversation_id: int) -> list[int]:
        return sorted(set(self._rooms.get(conversation_id, {}).values()))

    def is_online(self, conversation_id: int, user_id: int) -> bool:
        return user_id in self._rooms.get(conversation_id, {}).values()

    async def broadcast(self, conversation_id: int, payload: dict, skip: WebSocket | None = None) -> None:
        for websocket in list(self._rooms.get(conversation_id, {})):
            if websocket is skip:
                continue
            try:
                await websocket.send_json(payload)
            except Exception:  # a dead connection is dropped by its own receive loop
                self.remove(conversation_id, websocket)

    async def end(self, conversation_id: int) -> None:
        """Tell everyone in the conversation that it ended and close their sockets."""
        room = self._rooms.pop(conversation_id, {})
        for websocket in list(room):
            try:
                await websocket.send_json({"type": "ended"})
                await websocket.close(code=1000)
            except Exception:
                pass


manager = ConnectionManager()
