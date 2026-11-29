import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const LiveContext = createContext({ status: "connecting", tick: 0, last: null, history: [] });

export function LiveProvider({ children }) {
  const [status, setStatus] = useState("connecting");
  const [tick, setTick] = useState(0);
  const [last, setLast] = useState(null);
  const [history, setHistory] = useState([]);
  const socketRef = useRef(null);
  const retryRef = useRef(0);
  const timerRef = useRef(null);
  const tickTimerRef = useRef(null);

  const bump = useCallback(() => {
    clearTimeout(tickTimerRef.current);
    tickTimerRef.current = setTimeout(() => setTick((value) => value + 1), 350);
  }, []);

  const connect = useCallback(() => {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${protocol}://${window.location.host}/api/ws`);
    socketRef.current = socket;
    setStatus("connecting");

    socket.onopen = () => {
      retryRef.current = 0;
      setStatus("live");
      clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send("ping");
      }, 25000);
    };
    socket.onmessage = (message) => {
      try {
        const payload = JSON.parse(message.data);
        if (payload.topic === "hello" || payload.topic === "pong") return;
        setLast({ ...payload, at: Date.now() });
        if (payload.topic === "event.processed") {
          setHistory((items) => [payload.data, ...items].slice(0, 10));
        }
        bump();
      } catch {
        /* message non JSON : ignoré */
      }
    };
    socket.onclose = () => {
      setStatus("offline");
      clearInterval(timerRef.current);
      retryRef.current = Math.min(retryRef.current + 1, 6);
      setTimeout(connect, 800 * retryRef.current);
    };
    socket.onerror = () => socket.close();
  }, [bump]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(tickTimerRef.current);
      clearInterval(timerRef.current);
      if (socketRef.current) {
        socketRef.current.onclose = null;
        socketRef.current.close();
      }
    };
  }, [connect]);

  return (
    <LiveContext.Provider value={{ status, tick, last, history }}>{children}</LiveContext.Provider>
  );
}

export function useLive() {
  return useContext(LiveContext);
}
