import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly year = new Date().getFullYear();

  logout(): void {
    this.closeMenu();
    this.auth.logout();
  }

  closeMenu(): void {
    const toggler = document.querySelector<HTMLElement>('.navbar-toggler');
    if (!toggler || getComputedStyle(toggler).display === 'none') return;

    const menu = document.getElementById('mainNavbar');
    if (!menu?.classList.contains('show')) return;

    const Collapse = (
      window as Window & {
        bootstrap?: { Collapse: { getOrCreateInstance(el: Element): { hide(): void } } };
      }
    ).bootstrap?.Collapse;
    Collapse?.getOrCreateInstance(menu).hide();
  }

  displayName(): string {
    const user = this.auth.currentUser();
    return user?.full_name || user?.username || 'Usuario';
  }

  can(...codes: string[]): boolean {
    return this.auth.hasPermission(...codes);
  }
}
