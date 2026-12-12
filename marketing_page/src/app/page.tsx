import Hero from "@/sections/Hero";
import Close from "@/sections/Close";
import Evidence from "@/sections/Evidence";
import Figure from "@/sections/Figure";
import Integrate from "@/sections/Integrate";
import Layers from "@/sections/Layers";
import Monitor from "@/sections/Monitor";
import Pricing from "@/sections/Pricing";
import Thesis from "@/sections/Thesis";

export default function Page() {
  return (
    <main id="main">
      <Hero />
      <Thesis />
      <Evidence />
      <Monitor />
      <Layers />
      <Figure />
      <Integrate />
      <Pricing />
      {/* Close carries the footer so the ruler keeps "Close" active to the end. */}
      <Close />
    </main>
  );
}
