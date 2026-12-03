import { AnimatePresence, motion } from "framer-motion";
import { useSessionStore } from "./store/sessionStore";
import { HomeScreen } from "./screens/HomeScreen";
import { BuildingScreen } from "./screens/BuildingScreen";
import { BoardScreen } from "./screens/BoardScreen";
import { FileScreen } from "./screens/FileScreen";

const screenVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const screenTransition = { duration: 0.3 };

function ScreenWrapper({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      variants={screenVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={screenTransition}
      style={{ width: "100%", height: "100%" }}
    >
      {children}
    </motion.div>
  );
}

export default function App() {
  const screen = useSessionStore((s) => s.screen);

  return (
    <AnimatePresence mode="wait">
      {screen === "home" && (
        <ScreenWrapper key="home">
          <HomeScreen />
        </ScreenWrapper>
      )}
      {screen === "building" && (
        <ScreenWrapper key="building">
          <BuildingScreen />
        </ScreenWrapper>
      )}
      {screen === "board" && (
        <ScreenWrapper key="board">
          <BoardScreen />
        </ScreenWrapper>
      )}
      {screen === "file" && (
        <ScreenWrapper key="file">
          <FileScreen />
        </ScreenWrapper>
      )}
    </AnimatePresence>
  );
}
