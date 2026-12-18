import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { Button } from "./ui/button";

/** Shown instead of the friends list until the viewer has at least one class this semester. */
export function AddClassesFirst({ embedded = false }: { embedded?: boolean }) {
  const Heading = embedded ? "h2" : "h1";
  const content = (
    <section className="empty-state add-classes-first" aria-labelledby="add-classes-first">
      <CalendarPlus size={32} />
      <Heading id="add-classes-first">Add your timetable first</Heading>
      <p>You can see friends&apos; timetables after you add at least one class to this semester. Your classes are only visible to other members. The quickest way is <strong>Import PDF</strong> on My Timetable, which shows where to download it from the registration system. You can also add classes by hand.</p>
      <Button asChild><Link href="/my-timetable">Add your classes</Link></Button>
    </section>
  );
  return embedded ? content : <main id="main" className="main-container">{content}</main>;
}
