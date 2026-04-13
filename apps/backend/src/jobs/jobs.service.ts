import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../db/prisma.service';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { ApplyJobDto } from './dto/apply-job.dto';

@Injectable()
export class JobsService {
  constructor(private prisma: PrismaService) {}

  // ─── helpers ───────────────────────────────────────────────────────────────

  private generatePublicToken(): string {
    return crypto.randomBytes(12).toString('hex'); // 24-char unique token
  }

  /** Verify that userId is an admin/org_admin of the given organisation */
  private async assertOrgAdmin(userId: string, organisationId: string) {
    const membership = await this.prisma.organisationMember.findFirst({
      where: { userId, organisationId, role: 'admin', status: 'active' },
    });
    if (!membership) {
      throw new ForbiddenException('You are not an admin of this organisation');
    }
  }

  /** Verify that userId is an admin of the org that owns this job */
  private async assertJobAdmin(userId: string, jobId: string) {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    await this.assertOrgAdmin(userId, job.organisationId);
    return job;
  }

  /** Upsert skills and return their ids */
  private async upsertSkills(skills: string[]): Promise<string[]> {
    const ids: string[] = [];
    for (const name of skills) {
      const trimmed = name.trim();
      if (!trimmed) continue;
      const tag = await this.prisma.skillTag.upsert({
        where: { skill: trimmed },
        update: {},
        create: { skill: trimmed },
      });
      ids.push(tag.id);
    }
    return ids;
  }

  // ─── job CRUD ──────────────────────────────────────────────────────────────

  async createJob(userId: string, dto: CreateJobDto) {
    if (!dto.title?.trim()) throw new BadRequestException('Job title is required');
    if (!dto.description?.trim()) throw new BadRequestException('Job description is required');
    if (!dto.organisationId) throw new BadRequestException('organisationId is required');

    await this.assertOrgAdmin(userId, dto.organisationId);

    const publicToken = this.generatePublicToken();

    const skillIds = dto.skills?.length ? await this.upsertSkills(dto.skills) : [];

    const job = await this.prisma.job.create({
      data: {
        title: dto.title.trim(),
        description: dto.description.trim(),
        requirements: dto.requirements?.trim(),
        responsibilities: dto.responsibilities?.trim(),
        experienceLevel: dto.experienceLevel,
        employmentType: dto.employmentType,
        locationType: dto.locationType,
        location: dto.location?.trim(),
        salaryMin: dto.salaryMin ? Number(dto.salaryMin) : undefined,
        salaryMax: dto.salaryMax ? Number(dto.salaryMax) : undefined,
        salaryCurrency: dto.salaryCurrency,
        status: dto.status === 'draft' ? 'draft' : 'open',
        organisationId: dto.organisationId,
        publicToken,
        skills: skillIds.length
          ? { create: skillIds.map((skillId) => ({ skillId })) }
          : undefined,
      },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true } },
        _count: { select: { applications: true } },
      },
    });

    return this.formatJob(job);
  }

  async getJobsByOrg(userId: string, organisationId: string) {
    await this.assertOrgAdmin(userId, organisationId);

    const jobs = await this.prisma.job.findMany({
      where: { organisationId, deletedAt: null },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true } },
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return jobs.map((j) => this.formatJob(j));
  }

  async getJobById(jobId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true } },
        _count: { select: { applications: true } },
      },
    });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    return this.formatJob(job);
  }

  async getJobByPublicToken(token: string) {
    const job = await this.prisma.job.findUnique({
      where: { publicToken: token },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true, status: true } },
        _count: { select: { applications: true } },
      },
    });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    // Only public access to "open" jobs
    if (job.status !== 'open') {
      throw new NotFoundException('Job not found or not published');
    }
    return this.formatJob(job);
  }

  async updateJob(userId: string, jobId: string, dto: UpdateJobDto) {
    await this.assertJobAdmin(userId, jobId);

    const skillIds = dto.skills !== undefined
      ? await this.upsertSkills(dto.skills ?? [])
      : null;

    const job = await this.prisma.job.update({
      where: { id: jobId },
      data: {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(dto.description !== undefined && { description: dto.description.trim() }),
        ...(dto.requirements !== undefined && { requirements: dto.requirements?.trim() }),
        ...(dto.responsibilities !== undefined && { responsibilities: dto.responsibilities?.trim() }),
        ...(dto.experienceLevel !== undefined && { experienceLevel: dto.experienceLevel }),
        ...(dto.employmentType !== undefined && { employmentType: dto.employmentType }),
        ...(dto.locationType !== undefined && { locationType: dto.locationType }),
        ...(dto.location !== undefined && { location: dto.location?.trim() }),
        ...(dto.salaryMin !== undefined && { salaryMin: dto.salaryMin ? Number(dto.salaryMin) : null }),
        ...(dto.salaryMax !== undefined && { salaryMax: dto.salaryMax ? Number(dto.salaryMax) : null }),
        ...(dto.salaryCurrency !== undefined && { salaryCurrency: dto.salaryCurrency }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(skillIds !== null && {
          skills: {
            deleteMany: {},
            create: skillIds.map((skillId) => ({ skillId })),
          },
        }),
      },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true } },
        _count: { select: { applications: true } },
      },
    });

    return this.formatJob(job);
  }

  async updateJobStatus(userId: string, jobId: string, status: string) {
    const job = await this.assertJobAdmin(userId, jobId);
    const allowed = ['open', 'closed', 'draft'];
    if (!allowed.includes(status)) {
      throw new BadRequestException(`Status must be one of: ${allowed.join(', ')}`);
    }

    // If trying to publish (change to "open"), check if organisation is approved
    if (status === 'open' && job.status !== 'open') {
      const org = await this.prisma.organisation.findUnique({
        where: { id: job.organisationId },
      });
      if (!org || org.status !== 'active') {
        throw new BadRequestException('Your organisation must be approved before publishing jobs');
      }
    }

    const updatedJob = await this.prisma.job.update({
      where: { id: jobId },
      data: { status },
      include: {
        skills: { include: { skill: true } },
        organisation: { select: { legalName: true, tradingName: true, logoUrl: true } },
        _count: { select: { applications: true } },
      },
    });
    return this.formatJob(updatedJob);
  }

  async deleteJob(userId: string, jobId: string) {
    await this.assertJobAdmin(userId, jobId);
    await this.prisma.job.update({
      where: { id: jobId },
      data: { deletedAt: new Date() },
    });
    return { success: true };
  }

  // ─── applications ──────────────────────────────────────────────────────────

  async applyForJob(applicantId: string, jobId: string, dto: ApplyJobDto) {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    if (job.status !== 'open') throw new BadRequestException('This job is not accepting applications');

    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId, applicantId } },
    });
    if (existing) throw new ConflictException('You have already applied for this job');

    const application = await this.prisma.jobApplication.create({
      data: {
        jobId,
        applicantId,
        coverLetter: dto.coverLetter?.trim(),
        resumeUrl: dto.resumeUrl?.trim(),
        status: 'applied',
      },
    });

    return {
      id: application.id,
      jobId: application.jobId,
      status: application.status,
      createdAt: application.createdAt,
    };
  }

  async getApplications(userId: string, jobId: string) {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    await this.assertOrgAdmin(userId, job.organisationId);

    const applications = await this.prisma.jobApplication.findMany({
      where: { jobId },
      include: {
        applicant: {
          select: {
            id: true,
            name: true,
            email: true,
            profile: { select: { profileImage: true, phone: true, location: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return applications.map((a) => ({
      id: a.id,
      status: a.status,
      coverLetter: a.coverLetter,
      resumeUrl: a.resumeUrl,
      appliedAt: a.createdAt,
      applicant: {
        id: a.applicant.id,
        name: a.applicant.name,
        email: a.applicant.email,
        profileImage: a.applicant.profile?.profileImage ?? null,
        phone: a.applicant.profile?.phone ?? null,
        location: a.applicant.profile?.location ?? null,
      },
    }));
  }

  async updateApplicationStatus(userId: string, jobId: string, appId: string, status: string) {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.deletedAt) throw new NotFoundException('Job not found');
    await this.assertOrgAdmin(userId, job.organisationId);

    const allowed = ['applied', 'reviewing', 'shortlisted', 'interview_scheduled', 'rejected', 'hired'];
    if (!allowed.includes(status)) {
      throw new BadRequestException(`Status must be one of: ${allowed.join(', ')}`);
    }

    const application = await this.prisma.jobApplication.update({
      where: { id: appId },
      data: { status },
    });

    return { id: application.id, status: application.status };
  }

  /** Check if a user has already applied for a job */
  async getMyApplication(applicantId: string, jobId: string) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId, applicantId } },
    });
    return application ? { applied: true, status: application.status } : { applied: false };
  }

  // ─── formatter ─────────────────────────────────────────────────────────────

  private formatJob(job: any) {
    return {
      id: job.id,
      title: job.title,
      description: job.description,
      requirements: job.requirements,
      responsibilities: job.responsibilities,
      experienceLevel: job.experienceLevel,
      employmentType: job.employmentType,
      locationType: job.locationType,
      location: job.location,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      salaryCurrency: job.salaryCurrency,
      status: job.status,
      publicToken: job.publicToken,
      organisationId: job.organisationId,
      organisation: job.organisation,
      skills: job.skills?.map((s: any) => s.skill.skill) ?? [],
      applicationCount: job._count?.applications ?? 0,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}
