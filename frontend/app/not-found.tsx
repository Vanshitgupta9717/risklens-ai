import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <main className="route-state">
    <p className="eyebrow">RISKLENS AI</p>
    <h1>404</h1>
    <h2>This page could not be found.</h2>
    <p>Return to the overview to continue your review.</p>
    <Button asChild><Link href="/workspace/overview">Return to overview</Link></Button>
  </main>;
}
