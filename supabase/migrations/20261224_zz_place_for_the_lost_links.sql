-- Grief support links for A Place for the Lost, 2026-12-24, all HIDDEN until Taea picks the ones she wants (her
-- Decision 2). Each was opened and checked on 2026-12-24: the organization's own page, loading, with the phone
-- number and hours exactly as that page gives them. Left out on purpose: the ASPCA "877-GRIEF-10" number (it isn't on
-- aspca.org any more), fixed hours for Cornell (their page says hours change with the seasons), and callback hours for
-- the Chicago VMA line (its own page gives none). APLB and the AVMA turned the automated check away, so they aren't
-- here until someone has looked at them in a browser.
insert into public.memorial_links (kind, title, by, url, phone, note, published, sort)
select v.kind, v.title, v.by, v.url, v.phone, v.note, false, v.sort
from (values
  ('grief', 'Pet Loss Support Hotline', 'Cornell University College of Veterinary Medicine',
   'https://www.vet.cornell.edu/impact/community-impact/pet-loss-resources-and-support', '607-218-7457',
   'Kind volunteers to talk to. Their hours change with the seasons, so call to check. Their page also lists books, including books for children.', 10),
  ('grief', 'Pet Loss Support Helpline', 'Tufts Cummings School of Veterinary Medicine',
   'https://vet.tufts.edu/pet-loss-support-helpline', '508-839-7966',
   'Monday to Thursday, 6 to 9 pm Eastern. You can leave a voicemail any time, and they call back on their next shift.', 20),
  ('grief', 'Pet Loss Helpline', 'Chicago Veterinary Medical Association',
   'https://www.chicagovma.org/pet-loss-support/', '(630) 325-1600',
   'Free. Leave a message and a volunteer calls you back. They also run a free monthly support group online.', 30),
  ('grief', 'End of Life Care', 'ASPCA',
   'https://www.aspca.org/pet-care/general-pet-care/end-life-care', null,
   'Gentle, practical help with saying goodbye, aftercare and grief.', 40),
  ('grief', 'When a Pet Dies: How to Help Your Child Cope', 'American Academy of Pediatrics (HealthyChildren.org)',
   'https://www.healthychildren.org/English/healthy-living/emotional-wellness/Building-Resilience/Pages/when-a-pet-dies-how-to-help-your-child-cope.aspx', null,
   'For parents: how to talk with children of different ages about losing a pet, and ways to remember them together.', 50),
  ('grief', 'Supporting Children and Teens After the Death of a Pet or Companion Animal', 'Dougy Center and DoveLewis',
   'https://www.dougy.org/assets/uploads/DoveLewis-Dougy-Center_After-the-death-of-a-companion-animal.pdf', null,
   'A printable handout (PDF) for parents and caregivers, from a center that supports grieving children.', 60)
) as v(kind, title, by, url, phone, note, sort)
where not exists (select 1 from public.memorial_links l where l.url = v.url);
