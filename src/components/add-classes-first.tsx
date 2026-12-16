import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { Button } from "./ui/button";

/** Shown instead of the friends list until the viewer has at least one class this semester. */
export function AddClassesFirst() {
  return <section className="empty-state add-classes-first" aria-labelledby="add-classes-first">
    <CalendarPlus size={32} />
    <h2 id="add-classes-first">Add your timetable first</h2>
    <p>You can see friends&apos; timetables after you add at least one class to this semester. Your classes are only visible to approved members.</p>
    <Button asChild><Link href="/my-timetable">Add your classes</Link></Button>
  </section>;
}
