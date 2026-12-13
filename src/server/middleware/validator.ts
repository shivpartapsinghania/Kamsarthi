import { Request, Response, NextFunction } from 'express';

// Basic XSS & HTML tag stripper
export function sanitizeString(val: any): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:/gi, '')
    .trim();
}

// Recursively sanitize all string properties in request body
export function sanitizeBody(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    const cleanObject = (obj: any): any => {
      if (Array.isArray(obj)) {
        return obj.map(cleanObject);
      } else if (obj !== null && typeof obj === 'object') {
        const cleaned: Record<string, any> = {};
        for (const [key, value] of Object.entries(obj)) {
          cleaned[key] = cleanObject(value);
        }
        return cleaned;
      } else if (typeof obj === 'string') {
        return sanitizeString(obj);
      }
      return obj;
    };

    req.body = cleanObject(req.body);
  }
  next();
}

// Schema validator for Job Creation
export function validateJobPayload(req: Request, res: Response, next: NextFunction) {
  const { title, occupation, wageAmount, vacancies } = req.body;

  if (!title || typeof title !== 'string' || title.length < 3) {
    return res.status(400).json({ error: 'Job title must be at least 3 characters.', code: 'INVALID_TITLE' });
  }

  if (!occupation || typeof occupation !== 'string') {
    return res.status(400).json({ error: 'Trade occupation is required.', code: 'INVALID_OCCUPATION' });
  }

  const wage = Number(wageAmount);
  if (!Number.isFinite(wage) || wage < 100 || wage > 50000) {
    return res.status(400).json({
      error: 'Daily wage must be a realistic positive amount between ₹100 and ₹50,000.',
      code: 'INVALID_WAGE',
    });
  }

  if (vacancies !== undefined && (!Number.isFinite(Number(vacancies)) || Number(vacancies) < 1 || Number(vacancies) > 500)) {
    return res.status(400).json({ error: 'Vacancies count must be between 1 and 500.', code: 'INVALID_VACANCIES' });
  }

  next();
}

// Strict Financial Schema Validator for Work Diary (Zero silent defaults)
export function validateDiaryPayload(req: Request, res: Response, next: NextFunction) {
  const { workDate, agreedDailyWage, hoursWorked, overtimeHours, paymentReceived } = req.body;

  if (!workDate || isNaN(Date.parse(String(workDate)))) {
    return res.status(400).json({ error: 'A valid work date (YYYY-MM-DD) is required.', code: 'INVALID_DATE' });
  }

  if (agreedDailyWage === undefined || agreedDailyWage === null || agreedDailyWage === '') {
    return res.status(400).json({ error: 'Agreed daily wage is required.', code: 'INVALID_WAGE' });
  }
  const wage = Number(agreedDailyWage);
  if (!Number.isFinite(wage) || wage <= 0) {
    return res.status(400).json({ error: 'Agreed daily wage must be greater than zero.', code: 'INVALID_WAGE' });
  }

  if (hoursWorked === undefined || hoursWorked === null || hoursWorked === '') {
    return res.status(400).json({ error: 'Hours worked is required.', code: 'INVALID_HOURS' });
  }
  const hours = Number(hoursWorked);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
    return res.status(400).json({ error: 'Hours worked must be between 1 and 24 hours.', code: 'INVALID_HOURS' });
  }

  if (overtimeHours !== undefined && overtimeHours !== '') {
    const ot = Number(overtimeHours);
    if (!Number.isFinite(ot) || ot < 0 || ot > 16) {
      return res.status(400).json({ error: 'Overtime hours must be between 0 and 16.', code: 'INVALID_OVERTIME' });
    }
  }

  if (paymentReceived !== undefined && paymentReceived !== '') {
    const rec = Number(paymentReceived);
    if (!Number.isFinite(rec) || rec < 0) {
      return res.status(400).json({ error: 'Payment received cannot be negative.', code: 'INVALID_PAYMENT' });
    }
  }

  next();
}
