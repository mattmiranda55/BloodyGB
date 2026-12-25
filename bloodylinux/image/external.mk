# uClibc-ng's rounding modes need floating point registers, which this machine doesn't have.
# Buildroot only leaves them out where it knows of soft float, and for RISC-V it doesn't.
define UCLIBC_FLOAT_CONFIG
	$(call KCONFIG_DISABLE_OPT,UCLIBC_HAS_FPU)
	$(call KCONFIG_DISABLE_OPT,UCLIBC_HAS_FENV)
	$(call KCONFIG_ENABLE_OPT,UCLIBC_HAS_FLOATS)
	$(call KCONFIG_ENABLE_OPT,DO_C99_MATH)
endef
