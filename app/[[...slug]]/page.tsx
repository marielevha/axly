import { AxlyApp } from "@/components/axly/AxlyApp";

// Every page of Axly (/, /explore, /prompts/<id>, …) is served by the same app;
// the address is read on the client to show the right screen.
export default function Page() {
  return <AxlyApp />;
}
