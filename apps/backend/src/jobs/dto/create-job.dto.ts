export class CreateJobDto {
  organisationId: string;
  title: string;
  description: string;
  requirements?: string;
  responsibilities?: string;
  skills?: string[];           // array of skill names
  experienceLevel?: string;    // entry, mid, senior, executive
  employmentType?: string;     // full-time, part-time, contract, internship
  locationType?: string;       // remote, onsite, hybrid
  location?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  status?: string;             // open, draft
}
