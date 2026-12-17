export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AssistantRequest {
  message: string;
  history?: ChatMessage[];
}

export interface BatchDescriptionRequest {
  cropId: string;
  district: string;
  keywords: string;
}
