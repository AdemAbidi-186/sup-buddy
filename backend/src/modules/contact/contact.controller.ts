import { Body, Controller, Post } from '@nestjs/common';
import { IsEmail, IsIn, IsString, Length } from 'class-validator';
import { randomUUID } from 'crypto';
import { DbService } from '../../storage/db.service';

export const CONTACT_SUBJECTS = ['Question générale', 'Problème technique', 'Suggestion', 'Partenariat'];

class ContactDto {
  @IsString()
  @Length(2, 80, { message: 'Le nom doit contenir entre 2 et 80 caractères' })
  name: string;

  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email: string;

  @IsIn(CONTACT_SUBJECTS, { message: 'Objet invalide' })
  subject: string;

  @IsString()
  @Length(10, 2000, { message: 'Le message doit contenir entre 10 et 2000 caractères' })
  message: string;
}

/* Formulaire de contact public ; les messages sont lus dans la console d'administration */
@Controller('contact')
export class ContactController {
  constructor(private readonly db: DbService) {}

  @Post()
  send(@Body() dto: ContactDto) {
    const record = { id: randomUUID(), ...dto, name: dto.name.trim(), receivedAt: new Date().toISOString() };
    this.db.data.contactMessages.push(record);
    this.db.save();
    return { id: record.id, receivedAt: record.receivedAt };
  }
}
