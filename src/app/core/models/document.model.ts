export interface CourseDocument {
  id: string;
  title: string;
  subject: string;
  pageCount: number;
  uploadedAt: Date;
  status: "indexed" | "processing" | "error";
}
