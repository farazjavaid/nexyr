import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JobsService } from './jobs.service';
import { JwtGuard } from '../common/guards/jwt.guard';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { ApplyJobDto } from './dto/apply-job.dto';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  // ─── Public ──────────────────────────────────────────────────────────────

  @Get('public/:token')
  getByPublicToken(@Param('token') token: string) {
    return this.jobsService.getJobByPublicToken(token);
  }

  // ─── Protected ──────────────────────────────────────────────────────────

  @Post()
  @UseGuards(JwtGuard)
  createJob(@Request() req: any, @Body() dto: CreateJobDto) {
    return this.jobsService.createJob(req.user.userId, dto);
  }

  @Get('org/:orgId')
  @UseGuards(JwtGuard)
  getJobsByOrg(@Request() req: any, @Param('orgId') orgId: string) {
    return this.jobsService.getJobsByOrg(req.user.userId, orgId);
  }

  @Get(':id')
  @UseGuards(JwtGuard)
  getJobById(@Param('id') id: string) {
    return this.jobsService.getJobById(id);
  }

  @Patch(':id')
  @UseGuards(JwtGuard)
  updateJob(@Request() req: any, @Param('id') id: string, @Body() dto: UpdateJobDto) {
    return this.jobsService.updateJob(req.user.userId, id, dto);
  }

  @Patch(':id/status')
  @UseGuards(JwtGuard)
  updateJobStatus(@Request() req: any, @Param('id') id: string, @Body() body: { status: string }) {
    return this.jobsService.updateJobStatus(req.user.userId, id, body.status);
  }

  @Delete(':id')
  @UseGuards(JwtGuard)
  deleteJob(@Request() req: any, @Param('id') id: string) {
    return this.jobsService.deleteJob(req.user.userId, id);
  }

  // ─── Applications ────────────────────────────────────────────────────────

  @Post(':jobId/apply')
  @UseGuards(JwtGuard)
  applyForJob(@Request() req: any, @Param('jobId') jobId: string, @Body() dto: ApplyJobDto) {
    return this.jobsService.applyForJob(req.user.userId, jobId, dto);
  }

  @Get(':jobId/my-application')
  @UseGuards(JwtGuard)
  getMyApplication(@Request() req: any, @Param('jobId') jobId: string) {
    return this.jobsService.getMyApplication(req.user.userId, jobId);
  }

  @Get(':jobId/applications')
  @UseGuards(JwtGuard)
  getApplications(@Request() req: any, @Param('jobId') jobId: string) {
    return this.jobsService.getApplications(req.user.userId, jobId);
  }

  @Patch(':jobId/applications/:appId')
  @UseGuards(JwtGuard)
  updateApplicationStatus(
    @Request() req: any,
    @Param('jobId') jobId: string,
    @Param('appId') appId: string,
    @Body() body: { status: string },
  ) {
    return this.jobsService.updateApplicationStatus(req.user.userId, jobId, appId, body.status);
  }
}
