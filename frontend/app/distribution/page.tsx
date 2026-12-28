import type { Metadata } from "next";
import DistributionView from "~/components/views/distribution";

export const metadata: Metadata = {
  title: "Release",
  description:
    "Broadcast release deck to download masters, connect platforms, and schedule weekly drops.",
};

export default function Page() {
  return <DistributionView />;
}
