import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, takeUntil } from 'rxjs';
import { CustomersService } from '../../core/services/customers.service';
import { ProductsService } from '../../core/services/products.service';
import { SalesService } from '../../core/services/sales.service';
import { Customer, PaymentMethod, Product } from '../../core/models/api.models';
import { QrScanner } from '../../core/qr-scanner/qr-scanner';

interface CartLine {
  product_id: number;
  name: string;
  price: number;
  quantity: number;
}

@Component({
  selector: 'app-sale-create',
  imports: [ReactiveFormsModule, CurrencyPipe, QrScanner],
  templateUrl: './sale-create.html',
  styleUrl: './sale-create.scss',
})
export class SaleCreate implements OnInit, OnDestroy {
  private readonly customersService = inject(CustomersService);
  private readonly productsService = inject(ProductsService);
  private readonly salesService = inject(SalesService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy$ = new Subject<void>();
  private readonly productSearch$ = new Subject<string>();

  protected readonly customers = signal<Customer[]>([]);
  protected readonly productResults = signal<Product[]>([]);
  protected readonly selectedProduct = signal<Product | null>(null);
  protected readonly productQuery = signal('');
  protected readonly showProductMenu = signal(false);
  protected readonly searchingProducts = signal(false);
  protected readonly lines = signal<CartLine[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly paymentMethods: { value: PaymentMethod; label: string }[] = [
    { value: 'cash', label: 'Efectivo' },
    { value: 'card', label: 'Tarjeta' },
    { value: 'transfer', label: 'Transferencia' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    customer_id: [''],
    quantity: [1, [Validators.required, Validators.min(1)]],
    payment_method: ['cash' as PaymentMethod, Validators.required],
    tax: [0, [Validators.required, Validators.min(0)]],
  });

  protected readonly subtotal = computed(() =>
    Number(
      this.lines()
        .reduce((sum, line) => sum + line.price * line.quantity, 0)
        .toFixed(2)
    )
  );

  protected readonly taxAmount = signal(0);

  protected readonly total = computed(() =>
    Number((this.subtotal() + this.taxAmount()).toFixed(2))
  );

  ngOnInit(): void {
    this.loading.set(true);

    this.customersService.list().subscribe({
      next: (items) => {
        this.customers.set(items.filter((c) => c.is_active !== 0));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('No se pudieron cargar los clientes');
      },
    });

    this.productSearch$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((value) => {
        this.productQuery.set(value);
        this.searchProducts(value);
      });

    this.searchProducts('');

    this.form.controls.tax.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((value) => {
        this.taxAmount.set(Number(value) || 0);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.showProductMenu.set(false);
    }
  }

  onProductSearchInput(value: string): void {
    if (this.selectedProduct() && value !== this.selectedProductLabel(this.selectedProduct()!)) {
      this.selectedProduct.set(null);
    }
    this.showProductMenu.set(true);
    this.productSearch$.next(value);
  }

  openProductMenu(): void {
    this.showProductMenu.set(true);
    if (!this.productResults().length) {
      this.searchProducts(this.productQuery());
    }
  }

  selectProduct(product: Product): void {
    this.selectedProduct.set(product);
    this.productQuery.set(this.selectedProductLabel(product));
    this.showProductMenu.set(false);
    this.error.set('');
  }

  onQrScanned(code: string): void {
    const sku = code.trim();
    if (!sku) return;
    this.selectedProduct.set(null);
    this.productQuery.set(sku);
    this.showProductMenu.set(true);
    this.error.set('');
    this.searchingProducts.set(true);
    this.productsService
      .listPaged({ q: sku, field: 'sku', page: 1, pageSize: 10, active: 1 })
      .subscribe({
        next: (res) => {
          const items = res.data ?? [];
          this.productResults.set(items);
          this.searchingProducts.set(false);
          const exact = items.find((product) => product.sku.toLowerCase() === sku.toLowerCase());
          if (exact) this.selectProduct(exact);
          else if (!items.length) this.error.set(`No hay un producto con el SKU "${sku}"`);
        },
        error: () => {
          this.productResults.set([]);
          this.searchingProducts.set(false);
          this.error.set('No se pudo buscar el producto del QR');
        },
      });
  }

  clearSelectedProduct(): void {
    this.selectedProduct.set(null);
    this.productQuery.set('');
    this.showProductMenu.set(false);
    this.searchProducts('');
  }

  addLine(): void {
    const product = this.selectedProduct();
    const quantity = Number(this.form.controls.quantity.value);

    if (!product || !quantity || quantity <= 0) {
      this.error.set('Selecciona un producto y una cantidad válida');
      return;
    }

    const currentQty =
      this.lines().find((line) => line.product_id === product.id)?.quantity || 0;
    const requestedQty = currentQty + quantity;
    const availableStock = Number(product.stock);

    if (product.product_type !== 'service') {
      if (availableStock <= 0) {
        this.error.set(
          `Sin existencias para "${product.name}". Registra una compra antes de vender.`
        );
        return;
      }
      if (requestedQty > availableStock) {
        this.error.set(
          `Stock insuficiente para "${product.name}". Disponible: ${availableStock}`
        );
        return;
      }
    }

    this.error.set('');
    this.lines.update((current) => {
      const existing = current.find((line) => line.product_id === product.id);
      if (existing) {
        return current.map((line) =>
          line.product_id === product.id
            ? { ...line, quantity: line.quantity + quantity }
            : line
        );
      }
      return [
        ...current,
        {
          product_id: product.id,
          name: product.name,
          price: Number(product.price),
          quantity,
        },
      ];
    });

    this.form.patchValue({ quantity: 1 });
    this.clearSelectedProduct();
  }

  removeLine(productId: number): void {
    this.lines.update((current) => current.filter((line) => line.product_id !== productId));
  }

  submit(): void {
    if (this.lines().length === 0) {
      this.error.set('Agrega al menos un producto a la venta');
      return;
    }

    const paymentMethod = this.form.controls.payment_method.value;
    const tax = Number(this.form.controls.tax.value) || 0;
    const customerRaw = this.form.controls.customer_id.value;
    const customerId = customerRaw ? Number(customerRaw) : null;
    const total = this.total();

    this.saving.set(true);
    this.error.set('');

    this.salesService
      .create({
        customer_id: customerId,
        tax,
        items: this.lines().map((line) => ({
          product_id: line.product_id,
          quantity: line.quantity,
        })),
        payments: [{ method: paymentMethod, amount: total }],
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          void this.router.navigate(['/sales', res.id, 'recibo']);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(err.error?.message || 'No se pudo registrar la venta');
        },
      });
  }

  private searchProducts(query: string): void {
    this.searchingProducts.set(true);
    this.productsService
      .listPaged({
        q: query.trim(),
        field: 'all',
        page: 1,
        pageSize: 10,
        active: 1,
      })
      .subscribe({
        next: (res) => {
          this.productResults.set(res.data ?? []);
          this.searchingProducts.set(false);
        },
        error: () => {
          this.productResults.set([]);
          this.searchingProducts.set(false);
        },
      });
  }

  private selectedProductLabel(product: Product): string {
    return `${product.sku} — ${product.name}`;
  }
}
