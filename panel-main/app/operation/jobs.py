"""Long SSH work runs in the background; the dashboard polls its log. Jobs live in memory."""

import asyncio
import secrets
from collections.abc import Awaitable, Callable

from app.models.server import Job, JobStatus
from app.utils.logger import get_logger

logger = get_logger("server-jobs")
MAX_JOBS = 50

_jobs: dict[str, Job] = {}
_tasks: set[asyncio.Task] = set()


def get_job(job_id: str) -> Job | None:
    return _jobs.get(job_id)


def is_running(name: str) -> bool:
    return any(job.name == name and job.status == JobStatus.running for job in _jobs.values())


def add_line(job: Job, line: str) -> None:
    job.log.append(line[:500])
    del job.log[:-400]


async def _run(job: Job, work: Callable[[Job], Awaitable[None]]) -> None:
    try:
        await asyncio.wait_for(work(job), timeout=1800)
        job.status = JobStatus.success
        add_line(job, "Done")
    except Exception as exc:  # shown to the person who started the job
        job.status = JobStatus.failed
        detail = getattr(exc, "detail", None) or str(exc) or type(exc).__name__
        add_line(job, f"Failed: {detail}")
        logger.warning(f'Job "{job.name}" failed: {detail}')


def start(name: str, work: Callable[[Job], Awaitable[None]]) -> Job:
    finished = [key for key, job in _jobs.items() if job.status != JobStatus.running]
    while len(_jobs) >= MAX_JOBS and finished:
        _jobs.pop(finished.pop(0))
    job = Job(id=secrets.token_urlsafe(16), name=name)
    _jobs[job.id] = job
    task = asyncio.create_task(_run(job, work))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return job
