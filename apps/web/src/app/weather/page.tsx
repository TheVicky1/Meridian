import type { Metadata } from "next";
import { WeatherView } from "./WeatherView";

export const metadata: Metadata = {
  title: "Model weather",
  description: "How Claude, GPT and Gemini are behaving across agents that share anonymous behaviour stats with Meridian.",
};

export default function WeatherPage() {
  return <WeatherView />;
}
