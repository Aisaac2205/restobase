import { OmitType } from '@nestjs/mapped-types';
import { ListHistoryQueryDto } from './list-history-query.dto';

export class HistorySummaryQueryDto extends OmitType(ListHistoryQueryDto, [
  'page',
  'pageSize',
] as const) {}
