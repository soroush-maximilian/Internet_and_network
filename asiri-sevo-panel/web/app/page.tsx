import { MergedPanel } from "@/components/merged-panel"
import { getFullStatus } from "@/lib/status"

export const dynamic = "force-dynamic"

export default function Page() {
  return <MergedPanel initialStatus={getFullStatus()} />
}
