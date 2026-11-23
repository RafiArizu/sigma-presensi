import type { RequestHandler } from 'express';
import { StaffPeriodRecapModel, type RecapSort, type RecapSortOrder } from '../../models/StaffPeriodRecapModel.js';


function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function jakartaDate() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }
function period(request: Parameters<RequestHandler>[0]) {
  const today = jakartaDate();
  const startDate = request.query.start_date ?? `${today.slice(0, 8)}01`;
  const endDate = request.query.end_date ?? today;
  return isDate(startDate) && isDate(endDate) && startDate <= endDate ? { startDate, endDate } : null;
}

function sorting(request: Parameters<RequestHandler>[0]) {
  const allowedSorts: RecapSort[] = ['work_date', 'participant_name', 'institution_name', 'program_type'];
  const sortBy = typeof request.query.sort_by === 'string' && allowedSorts.includes(request.query.sort_by as RecapSort)
    ? request.query.sort_by as RecapSort
    : 'work_date';
  const sortOrder: RecapSortOrder = request.query.sort_order === 'asc' ? 'asc' : 'desc';
  return { sortBy, sortOrder };
}

export const staffPeriodRecapController: RequestHandler = async (request, response, next) => {
  try {
    const selectedPeriod = period(request);
    if (!selectedPeriod) { response.status(400).json({ code: 'INVALID_RECAP_PERIOD', message: 'Periode rekap tidak valid' }); return; }
    const selectedSorting = sorting(request);
    const rows = await StaffPeriodRecapModel.findRows(Number(request.session.userId), selectedPeriod.startDate, selectedPeriod.endDate, selectedSorting.sortBy, selectedSorting.sortOrder);
    response.json({ period: selectedPeriod, sorting: selectedSorting, records: rows });
  } catch (error) { next(error); }
};



