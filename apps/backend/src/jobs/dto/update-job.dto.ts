export class UpdateJobDto {
  title?: string;
  description?: string;
  requirements?: string;
  responsibilities?: string;
  skills?: string[];
  experienceLevel?: string;
  employmentType?: string;
  locationType?: string;
  location?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  status?: string;
}
