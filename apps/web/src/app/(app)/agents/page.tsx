"use client";

import { Button, CenterEmpty } from "@/components/ui";

export default function AgentsIndex() {
  return (
    <CenterEmpty
      text="Pick an agent to see its behaviour, or add a new one."
      action={
        <Button variant="primary" icon="plus" href="/agents/new">
          Add agent
        </Button>
      }
    />
  );
}
