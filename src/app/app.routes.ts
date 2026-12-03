import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/black-friday/black-friday-page.component').then(
        (m) => m.BlackFridayPageComponent,
      ),
  },
  { path: '**', redirectTo: '' },
];
