import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideIcons } from '@ng-icons/core';
import { 
  heroChartBarSquare, 
  heroCpuChip, 
  heroFolderOpen, 
  heroAcademicCap, 
  heroArrowTrendingUp, 
  heroShieldCheck,
  heroArrowRightOnRectangle,
  heroMagnifyingGlass,
  heroFire
} from '@ng-icons/heroicons/outline';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    provideIcons({
      heroChartBarSquare,
      heroCpuChip,
      heroFolderOpen,
      heroAcademicCap,
      heroArrowTrendingUp,
      heroShieldCheck,
      heroArrowRightOnRectangle,
      heroMagnifyingGlass,
      heroFire
    })
  ]
};