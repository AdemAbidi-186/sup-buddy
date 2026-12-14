import { IsEmail, IsString, Length, Matches } from 'class-validator';

export class RegisterDto {
  @IsString()
  @Length(2, 80, { message: 'Le nom doit contenir entre 2 et 80 caractères' })
  fullName: string;

  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email: string;

  @IsString()
  @Length(8, 72, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @Matches(/\d/, { message: 'Le mot de passe doit contenir au moins un chiffre' })
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @Length(8, 72, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @Matches(/\d/, { message: 'Le mot de passe doit contenir au moins un chiffre' })
  newPassword: string;
}

export class DeleteAccountDto {
  @IsString()
  password: string;
}

export class LoginDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email: string;

  @IsString()
  password: string;
}
