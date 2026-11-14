import { Global, Module } from '@nestjs/common';
import { RagClientService } from './rag-client.service';

@Global()
@Module({
  providers: [RagClientService],
  exports: [RagClientService],
})
export class RagClientModule {}
