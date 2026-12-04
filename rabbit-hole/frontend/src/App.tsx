import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { useSessionStore } from "./store/sessionStore";
import { HomeScreen } from "./screens/HomeScreen";
import { BuildingScreen, LIGHTS_ON_MS } from "./screens/BuildingScreen";
import { BoardScreen } from "./screens/BoardScreen";
import { FileScreen } from "./screens/FileScreen";

const screenVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const screenTransition = { duration: 0.3 };

function ScreenWrapper({ children, instant = false }: { children: React.ReactNode; instant?: boolean }) {
  return (
    <motion.div
      variants={screenVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={instant ? { duration: 0 } : screenTransition}
      style={{ width: "100%", height: "100%" }}
    >
      {children}
    </motion.div>
  );
}

export default function App() {
  const screen = useSessionStore((s) => s.screen);
  const reduced = useReducedMotion();
  // `shown` lags `screen` only to hold the building screen for the lights-on transition.
  const [shown, setShown] = useState(screen);
  const [instant, setInstant] = useState(false);

  useEffect(() => {
    if (screen === shown) return;
    if (shown === "building" && screen === "board") {
      // Hold for the Lights_On_Transition (<= 600 ms); reduced motion swaps at once.
      setInstant(true);
      if (reduced) {
        setShown("board");
        return;
      }
      const t = setTimeout(() => setShown("board"), LIGHTS_ON_MS);
      return () => clearTimeout(t);
    }
    setInstant(false);
    setShown(screen);
  }, [screen, shown, reduced]);

  return (
    <AnimatePresence mode="wait">
      {shown === "home" && (
        <ScreenWrapper key="home">
          <HomeScreen />
        </ScreenWrapper>
      )}
      {shown === "building" && (
        <ScreenWrapper key="building" instant={instant}>
          <BuildingScreen />
        </ScreenWrapper>
      )}
      {shown === "board" && (
        <ScreenWrapper key="board" instant={instant}>
          <BoardScreen />
        </ScreenWrapper>
      )}
      {shown === "file" && (
        <ScreenWrapper key="file">
          <FileScreen />
        </ScreenWrapper>
      )}
    </AnimatePresence>
  );
}
