import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, takeUntil } from 'rxjs';
import { toDataURL } from 'qrcode';
import { environment } from '../../../environments/environment';
import { CategoriesService } from '../../core/services/categories.service';
import { ProductsService } from '../../core/services/products.service';
import { AuthService } from '../../core/services/auth.service';
import {
  Category,
  Product,
  ProductSearchField,
  ProductType,
} from '../../core/models/api.models';
import { QrScanner } from '../../core/qr-scanner/qr-scanner';
import { hideBootstrapModal, showBootstrapModal } from '../../core/utils/bootstrap-modal';

@Component({
  selector: 'app-products',
  imports: [ReactiveFormsModule, CurrencyPipe, QrScanner],
  templateUrl: './products.html',
  styles: [
    `
      .ax-photo-thumb {
        padding: 0;
        border: 0;
        background: transparent;
        line-height: 0;
        cursor: zoom-in;
      }
      .ax-photo-view {
        position: fixed;
        inset: 0;
        z-index: 2000;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.75rem;
        padding: 1.5rem 1rem 2rem;
        background: rgba(12, 18, 24, 0.86);
      }
      .ax-photo-view img {
        max-width: min(960px, 94vw);
        max-height: 80vh;
        object-fit: contain;
        border-radius: 0.5rem;
        background: #fff;
      }
      .ax-photo-view .btn-close {
        position: absolute;
        top: 1rem;
        right: 1rem;
      }

      @media (max-width: 1199.98px) {
        .ax-products-wrap {
          background: transparent;
          border: 0;
          box-shadow: none;
          overflow: visible;
        }

        .ax-products-table thead {
          display: none;
        }

        .ax-products-table,
        .ax-products-table tbody {
          display: block;
        }

        .ax-products-table tr {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          gap: 0.15rem 0.75rem;
          margin-bottom: 0.85rem;
          padding: 0.85rem;
          border: 1px solid var(--ax-border);
          border-radius: var(--ax-radius);
          background: var(--ax-card);
          box-shadow: var(--ax-shadow-soft);
          min-width: 0;
        }

        .ax-products-table tr.table-secondary {
          --bs-table-bg: #eef2f5;
          background: #eef2f5;
        }

        .ax-products-table td {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          grid-column: 1 / -1;
          min-width: 0;
          padding: 0.35rem 0;
          border: 0;
          text-align: right;
          background: transparent !important;
        }

        .ax-products-table td::before {
          content: attr(data-label);
          flex: 0 0 auto;
          font-size: 0.75rem;
          font-weight: 700;
          letter-spacing: 0.03em;
          text-transform: uppercase;
          color: var(--ax-muted);
          text-align: left;
        }

        .ax-products-table td.ax-product-photo {
          grid-column: 1;
          grid-row: 1 / span 2;
          padding: 0;
        }

        .ax-products-table td.ax-product-photo::before,
        .ax-products-table td.ax-product-name::before,
        .ax-products-table td.ax-product-sku::before {
          content: none;
        }

        .ax-products-table td.ax-product-name {
          grid-column: 2;
          grid-row: 1;
          justify-content: flex-start;
          padding: 0;
          font-weight: 700;
          text-align: left;
        }

        .ax-products-table td.ax-product-sku {
          grid-column: 2;
          grid-row: 2;
          justify-content: flex-start;
          padding: 0 0 0.35rem;
          color: var(--ax-muted);
          text-align: left;
        }

        .ax-products-table td.ax-product-actions {
          flex-wrap: wrap;
          justify-content: flex-end;
          padding-top: 0.55rem;
        }

        .ax-products-empty {
          display: block;
          padding: 0;
          box-shadow: none;
        }

        .ax-products-empty td {
          display: block;
          text-align: center;
        }

        .ax-products-empty td::before {
          content: none;
        }

        .pagination {
          flex-wrap: wrap;
          gap: 0.25rem;
        }
      }

      @media (min-width: 768px) and (max-width: 1199.98px) {
        .ax-products-table tbody {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.85rem;
          align-items: stretch;
        }

        .ax-products-table tr {
          position: relative;
          grid-template-columns: 1fr 1fr;
          margin-bottom: 0;
          height: 100%;
          align-content: start;
        }

        .ax-products-table td.ax-product-photo {
          position: absolute;
          top: 0.85rem;
          left: 0.85rem;
          grid-column: auto;
          grid-row: auto;
          width: 48px;
          padding: 0;
        }

        .ax-products-table td.ax-product-name,
        .ax-products-table td.ax-product-sku {
          grid-column: 1 / -1;
          grid-row: auto;
          padding-left: 3.6rem;
        }

        .ax-products-table td.ax-product-name {
          order: -2;
        }

        .ax-products-table td.ax-product-sku {
          order: -1;
        }

        .ax-products-table td:not(.ax-product-photo):not(.ax-product-name):not(.ax-product-sku):not(.ax-product-actions) {
          grid-column: auto;
          flex-wrap: wrap;
          align-items: flex-start;
        }

        .ax-products-table td.ax-product-actions,
        .ax-products-empty {
          grid-column: 1 / -1;
        }
      }
    `,
  ],
})
export class Products implements OnInit, OnDestroy {
  private readonly productsService = inject(ProductsService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly destroy$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();

  protected readonly products = signal<Product[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly editingProduct = signal<Product | null>(null);
  protected readonly createPreview = signal<string | null>(null);
  protected readonly editPreview = signal<string | null>(null);
  protected readonly createImageError = signal('');
  protected readonly editImageError = signal('');
  protected readonly removeImage = signal(false);
  protected readonly labelProduct = signal<Product | null>(null);
  protected readonly labelQr = signal<string | null>(null);
  protected readonly photoView = signal<{ src: string; name: string } | null>(null);
  private createImage: File | null = null;
  private editImage: File | null = null;

  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly total = signal(0);
  protected readonly totalPages = signal(1);
  protected readonly searchField = signal<ProductSearchField>('all');
  protected readonly searchText = signal('');

  protected readonly pageNumbers = computed(() => {
    const current = this.page();
    const total = this.totalPages();
    const windowSize = 5;
    let start = Math.max(1, current - Math.floor(windowSize / 2));
    let end = Math.min(total, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  protected readonly rangeLabel = computed(() => {
    const total = this.total();
    if (!total) return '0 resultados';
    const from = (this.page() - 1) * this.pageSize() + 1;
    const to = Math.min(this.page() * this.pageSize(), total);
    return `${from}-${to} de ${total}`;
  });

  protected readonly searchFields: { value: ProductSearchField; label: string }[] = [
    { value: 'all', label: 'Todos los campos' },
    { value: 'sku', label: 'SKU' },
    { value: 'name', label: 'Nombre' },
    { value: 'category', label: 'Categoría' },
    { value: 'type', label: 'Tipo' },
    { value: 'status', label: 'Estado' },
  ];

  protected readonly productTypes: { value: ProductType; label: string }[] = [
    { value: 'product', label: 'Producto' },
    { value: 'spare_part', label: 'Refacción' },
    { value: 'service', label: 'Servicio' },
  ];

  protected readonly createForm = this.fb.nonNullable.group({
    sku: ['', Validators.required],
    name: ['', Validators.required],
    category_id: ['', Validators.required],
    product_type: ['product' as ProductType, Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    cost: [0, [Validators.required, Validators.min(0)]],
  });

  protected readonly editForm = this.fb.nonNullable.group({
    sku: ['', Validators.required],
    name: ['', Validators.required],
    category_id: ['', Validators.required],
    product_type: ['product' as ProductType, Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    cost: [0, [Validators.required, Validators.min(0)]],
    is_active: [true],
  });

  protected canManageProducts(): boolean {
    return this.auth.hasPermission('products.manage');
  }

  ngOnInit(): void {
    this.categoriesService.list().subscribe({
      next: (cats) => this.categories.set(cats),
      error: () => this.error.set('No se pudieron cargar las categorías'),
    });

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((value) => {
        this.searchText.set(value);
        this.page.set(1);
        this.load();
      });

    this.load();
  }

  ngOnDestroy(): void {
    this.revokePreview(this.createPreview());
    this.revokePreview(this.editPreview());
    this.destroy$.next();
    this.destroy$.complete();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');

    this.productsService
      .listPaged({
        q: this.searchText(),
        field: this.searchField(),
        page: this.page(),
        pageSize: this.pageSize(),
      })
      .subscribe({
        next: (res) => {
          this.products.set(res.data ?? []);
          this.total.set(res.meta?.total ?? 0);
          this.page.set(res.meta?.page ?? 1);
          this.pageSize.set(res.meta?.pageSize ?? 10);
          this.totalPages.set(res.meta?.totalPages ?? 1);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          this.error.set(err.error?.message || 'No se pudieron cargar los productos');
        },
      });
  }

  onSearchInput(value: string): void {
    this.searchInput$.next(value);
  }

  onSearchFieldChange(value: string): void {
    this.searchField.set((value as ProductSearchField) || 'all');
    this.page.set(1);
    this.load();
  }

  clearSearch(): void {
    this.searchText.set('');
    this.searchField.set('all');
    this.page.set(1);
    this.load();
  }

  onQrScanned(code: string): void {
    const sku = code.trim();
    if (!sku) return;
    this.searchField.set('sku');
    this.searchText.set(sku);
    this.page.set(1);
    this.error.set('');
    this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.page.set(page);
    this.load();
  }

  onPageSizeChange(value: string): void {
    const size = Number(value) || 10;
    this.pageSize.set(size);
    this.page.set(1);
    this.load();
  }

  create(): void {
    if (!this.canManageProducts() || this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    const value = this.createForm.getRawValue();
    this.productsService
      .create(
        {
          sku: value.sku,
          name: value.name,
          category_id: Number(value.category_id),
          product_type: value.product_type,
          price: Number(value.price),
          cost: Number(value.cost),
        },
        this.createImage
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.success.set(
            'Producto creado con stock 0. Registra una compra para ingresar existencias.'
          );
          this.resetCreateImage();
          this.createForm.reset({
            sku: '',
            name: '',
            category_id: '',
            product_type: 'product',
            price: 0,
            cost: 0,
          });
          this.hideModal('productCreateModal');
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(err.error?.message || 'No se pudo crear el producto');
        },
      });
  }

  openCreate(): void {
    if (!this.canManageProducts()) return;
    this.resetCreateImage();
    this.createForm.reset({
      sku: '',
      name: '',
      category_id: '',
      product_type: 'product',
      price: 0,
      cost: 0,
    });
    this.showModal('productCreateModal');
  }

  openEdit(product: Product): void {
    if (!this.canManageProducts()) return;

    this.resetEditImage();
    this.editingProduct.set(product);
    this.editForm.reset({
      sku: product.sku,
      name: product.name,
      category_id: String(product.category_id),
      product_type: product.product_type,
      price: Number(product.price),
      cost: Number(product.cost),
      is_active: product.is_active !== 0,
    });
    this.showModal('productEditModal');
  }

  update(): void {
    const product = this.editingProduct();
    if (!product || !this.canManageProducts() || this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    const value = this.editForm.getRawValue();
    this.productsService
      .update(
        product.id,
        {
          sku: value.sku,
          name: value.name,
          category_id: Number(value.category_id),
          product_type: value.product_type,
          price: Number(value.price),
          cost: Number(value.cost),
          is_active: value.is_active ? 1 : 0,
          remove_image: this.removeImage() && !this.editImage,
        },
        this.editImage
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.success.set('Producto actualizado correctamente');
          this.resetEditImage();
          this.hideModal('productEditModal');
          this.editingProduct.set(null);
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(err.error?.message || 'No se pudo actualizar el producto');
        },
      });
  }

  typeLabel(type: ProductType): string {
    return this.productTypes.find((t) => t.value === type)?.label || type;
  }

  openPhoto(src: string, name: string): void {
    this.photoView.set({ src, name });
  }

  closePhoto(): void {
    this.photoView.set(null);
  }

  @HostListener('document:keydown.escape')
  onPhotoEscape(): void {
    if (this.photoView()) this.closePhoto();
  }

  imageSrc(product: Product | null): string | null {
    if (!product?.image_path) return null;
    const origin = environment.apiUrl.replace(/\/api\/?$/, '');
    const version = product.updated_at ? `?v=${encodeURIComponent(product.updated_at)}` : '';
    return `${origin}/${product.image_path}${version}`;
  }

  onCreateImage(files: FileList | null): void {
    const file = this.pickImage(files, this.createImageError);
    if (!file) {
      if (files?.length) this.clearFileInput('productImage');
      else {
        this.createImage = null;
        this.revokePreview(this.createPreview());
        this.createPreview.set(null);
      }
      return;
    }
    this.createImage = file;
    this.revokePreview(this.createPreview());
    this.createPreview.set(URL.createObjectURL(file));
  }

  onEditImage(files: FileList | null): void {
    const file = this.pickImage(files, this.editImageError);
    if (!file) {
      if (files?.length) this.clearFileInput('editProductImage');
      else {
        this.editImage = null;
        this.revokePreview(this.editPreview());
        this.editPreview.set(null);
      }
      return;
    }
    this.editImage = file;
    this.removeImage.set(false);
    this.revokePreview(this.editPreview());
    this.editPreview.set(URL.createObjectURL(file));
  }

  onRemoveImageChange(checked: boolean): void {
    this.removeImage.set(checked);
    if (checked) {
      this.editImage = null;
      this.revokePreview(this.editPreview());
      this.editPreview.set(null);
      this.clearFileInput('editProductImage');
    }
  }

  async printLabel(product: Product): Promise<void> {
    try {
      const dataUrl = await toDataURL(product.sku, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 280,
      });
      this.labelProduct.set(product);
      this.labelQr.set(dataUrl);
      this.error.set('');
      this.showModal('productLabelModal');
    } catch {
      this.error.set('No se pudo generar el QR');
    }
  }

  printOpenLabel(): void {
    const product = this.labelProduct();
    const dataUrl = this.labelQr();
    if (!product || !dataUrl) return;

    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.position = 'fixed';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);

    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      frame.remove();
      this.error.set('No se pudo preparar la impresión');
      return;
    }

    const name = this.escapeHtml(product.name);
    const sku = this.escapeHtml(product.sku);
    doc.open();
    doc.write(`<!DOCTYPE html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Etiqueta ${sku}</title>
          <style>
            body { font-family: sans-serif; text-align: center; margin: 24px; color: #14202b; }
            img { width: 240px; height: 240px; }
            h1 { font-size: 18px; margin: 12px 0 4px; }
            p { margin: 0; letter-spacing: 0.04em; font-size: 14px; }
          </style>
        </head>
        <body>
          <img src="${dataUrl}" alt="QR ${sku}" />
          <h1>${name}</h1>
          <p>${sku}</p>
        </body>
      </html>`);
    doc.close();
    win.focus();
    win.print();
    window.setTimeout(() => frame.remove(), 1000);
  }

  printEditingLabel(): void {
    const product = this.editingProduct();
    if (!product) return;
    const sku = this.editForm.getRawValue().sku.trim();
    if (sku !== product.sku) {
      this.editImageError.set('Guarda el cambio de SKU antes de imprimir la etiqueta.');
      return;
    }
    this.editImageError.set('');
    void this.printLabel({ ...product, name: this.editForm.getRawValue().name });
  }

  private pickImage(
    files: FileList | null,
    error: { set: (value: string) => void }
  ): File | null {
    const file = files?.item(0) ?? null;
    if (!file) {
      error.set('');
      return null;
    }
    const name = file.name.toLowerCase();
    const typeOk =
      file.type === 'image/jpeg' ||
      file.type === 'image/png' ||
      file.type === 'image/webp' ||
      file.type === '';
    const extOk = /\.(jpe?g|png|webp)$/.test(name);
    if (!typeOk || !extOk || file.size <= 0 || file.size > 5 * 1024 * 1024) {
      error.set('Usa una foto JPG, PNG o WebP de hasta 5 MB.');
      return null;
    }
    error.set('');
    return file;
  }

  private resetCreateImage(): void {
    this.createImage = null;
    this.createImageError.set('');
    this.revokePreview(this.createPreview());
    this.createPreview.set(null);
    this.clearFileInput('productImage');
  }

  private resetEditImage(): void {
    this.editImage = null;
    this.editImageError.set('');
    this.removeImage.set(false);
    this.revokePreview(this.editPreview());
    this.editPreview.set(null);
    this.clearFileInput('editProductImage');
  }

  private revokePreview(current: string | null): void {
    if (current?.startsWith('blob:')) URL.revokeObjectURL(current);
  }

  private clearFileInput(id: string): void {
    const input = document.getElementById(id);
    if (input instanceof HTMLInputElement) input.value = '';
  }

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  private showModal(id: string): void {
    showBootstrapModal(id);
  }

  private hideModal(id: string): void {
    hideBootstrapModal(id);
  }
}
