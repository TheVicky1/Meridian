import { Suspense } from "react";
import { BehaviourList } from "./BehaviourList";

export default function BehaviourLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <BehaviourList />
      </Suspense>
      <Suspense fallback={null}>{children}</Suspense>
    </>
  );
}
