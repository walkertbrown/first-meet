// Her own time beside Eastern, as /live (5.6) and /platform (5.24) write it (ruled Dec 2, 9:35 and 9:40 AM):
// the bracket never breaks across a line (look 8), and 12 am reads "midnight", since "12 am" is misread by a day.

/** Joins a phrase with no-break spaces so it never breaks across a line ("88 days", "February 27", "(7 pm your time)"). */
export const keep = (s: string) => s.replace(/ /g, ' ');

/** Her time of day with 12 am as "midnight": "12 am", "12:00 am" and "Saturday 12 am" all turn. */
export const midnight = (s: string) => s.replace(/[  ]/g, ' ').replace(/\b12(:00)? am\b/, 'midnight');
