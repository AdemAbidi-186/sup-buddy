export interface Citation {
  documentName: string;
  pageNumber: number;
  highlightedText?: string;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  content: string;
  sources?: Citation[];
  isVerifiedMath?: boolean;
  timestamp: Date;
}
