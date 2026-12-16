import { Hero } from "@/components/hero";
import { Descent } from "@/components/descent";
import { Capabilities } from "@/components/capabilities";
import { Experience } from "@/components/experience";
import { About } from "@/components/about";
import { ContactSection } from "@/components/contact-flight";
import { Contact } from "@/components/contact";
import { GithubGraph } from "@/components/github-graph";
import { MissionHud } from "@/components/mission-hud";
import { AltitudeRuler } from "@/components/altitude-ruler";

export default function Home() {
  return (
    <>
      <Hero />
      <Descent />
      <Capabilities />
      <Experience />
      <About />
      <ContactSection still={<Contact />} graph={<GithubGraph />} />
      <MissionHud />
      <AltitudeRuler />
    </>
  );
}
