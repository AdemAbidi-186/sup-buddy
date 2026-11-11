import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Sidebar } from './shared/components/sidebar/sidebar';
import { NavbarPublic } from './shared/components/navbar-public/navbar-public';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Sidebar, NavbarPublic],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  title = 'supbuddy-frontend';
}